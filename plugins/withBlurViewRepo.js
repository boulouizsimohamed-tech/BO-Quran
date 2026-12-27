const { withProjectBuildGradle, withSettingsGradle } = require('@expo/config-plugins');

/**
 * Expo config plugin: route com.github.Dimezis:BlurView (used by expo-blur)
 * to JitPack before mavenCentral(), and exclude that group from mavenCentral()
 * so Gradle never queries repo.maven.apache.org for it.
 *
 * JitPack occasionally returns HTTP 429 when Gradle falls through from Maven
 * Central; pinning the group to JitPack first keeps EAS Android builds stable.
 *
 * Idempotent: safe to run on an already-patched android/build.gradle or
 * android/settings.gradle.
 */
const BLURVIEW_GROUP = 'com.github.Dimezis';
const JITPACK_URL = 'https://www.jitpack.io';
const PATCH_MARKER = '// withBlurViewRepo: pin com.github.Dimezis to JitPack first';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isIdentChar(char) {
  return !!char && /[A-Za-z0-9_$]/.test(char);
}

function skipQuoted(text, start) {
  const quote = text[start];
  const triple = text[start + 1] === quote && text[start + 2] === quote;
  if (triple) {
    let i = start + 3;
    while (i < text.length) {
      if (text[i] === '\\') {
        i += 2;
        continue;
      }
      if (text[i] === quote && text[i + 1] === quote && text[i + 2] === quote) {
        return i + 3;
      }
      i += 1;
    }
    return text.length;
  }
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    if (text[i] === '\n') return i;
    i += 1;
  }
  return text.length;
}

/**
 * If a comment or quoted string starts at `index`, returns the index just
 * after it; otherwise returns -1.
 */
function skipNonCodeAt(text, index) {
  const char = text[index];
  const next = text[index + 1];
  if (char === '/' && next === '/') {
    const newline = text.indexOf('\n', index + 2);
    return newline === -1 ? text.length : newline + 1;
  }
  if (char === '/' && next === '*') {
    const end = text.indexOf('*/', index + 2);
    return end === -1 ? text.length : end + 2;
  }
  if (char === '\'' || char === '"') {
    return skipQuoted(text, index);
  }
  return -1;
}

/** Returns the index just after the matching close char, or -1. */
function findMatching(text, openIndex, openChar, closeChar) {
  let depth = 0;
  let i = openIndex;
  while (i < text.length) {
    const skipped = skipNonCodeAt(text, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    const char = text[i];
    if (char === openChar) {
      depth += 1;
    } else if (char === closeChar) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return -1;
}

/** Finds a bare identifier in code (ignores comments and strings). */
function findCodeIdentifier(text, name, fromIndex, limit = text.length) {
  let i = fromIndex;
  while (i < limit) {
    const skipped = skipNonCodeAt(text, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    if (
      text.startsWith(name, i) &&
      !isIdentChar(text[i - 1]) &&
      text[i - 1] !== '.' &&
      !isIdentChar(text[i + name.length])
    ) {
      return i;
    }
    i += 1;
  }
  return -1;
}

function hasExcludeGroup(text) {
  const group = escapeRegExp(BLURVIEW_GROUP);
  const re = new RegExp(
    `\\bexcludeGroup\\s*(?:\\(\\s*)?(?:group\\s*:\\s*)?(['"])${group}\\1`,
  );
  return re.test(text);
}

function hasScopedJitpack(text) {
  if (text.includes(PATCH_MARKER)) return true;
  const group = escapeRegExp(BLURVIEW_GROUP);
  const includeRe = new RegExp(`\\bincludeGroup\\s*(?:\\(\\s*)?(['"])${group}\\1`);
  let search = 0;
  while (search < text.length) {
    const jitpackIndex = text.indexOf('jitpack.io', search);
    if (jitpackIndex === -1) return false;
    const windowText = text.slice(jitpackIndex, Math.min(text.length, jitpackIndex + 400));
    if (includeRe.test(windowText)) return true;
    search = jitpackIndex + 'jitpack.io'.length;
  }
  return false;
}

function parseMavenCentralAt(text, index) {
  const nameEnd = index + 'mavenCentral'.length;
  let cursor = nameEnd;
  while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) cursor += 1;

  if (text[cursor] === '(') {
    const parenEnd = findMatching(text, cursor, '(', ')');
    if (parenEnd === -1) return null;
    const args = text.slice(cursor + 1, parenEnd - 1).trim();
    if (args.length > 0) return null;

    let afterParen = parenEnd;
    while (
      afterParen < text.length &&
      (text[afterParen] === ' ' || text[afterParen] === '\t')
    ) {
      afterParen += 1;
    }
    if (text[afterParen] === '{') {
      const blockEnd = findMatching(text, afterParen, '{', '}');
      if (blockEnd === -1) return null;
      return { index, statementEnd: blockEnd, blockStart: afterParen, blockEnd };
    }
    return { index, statementEnd: parenEnd, blockStart: -1, blockEnd: -1 };
  }

  if (text[cursor] === '{') {
    const blockEnd = findMatching(text, cursor, '{', '}');
    if (blockEnd === -1) return null;
    return { index, statementEnd: blockEnd, blockStart: cursor, blockEnd };
  }

  return null;
}

function buildRepoInsertion(indent, ownLine) {
  if (!ownLine) {
    return `maven { url '${JITPACK_URL}'; content { includeGroup '${BLURVIEW_GROUP}' } }; `;
  }
  return [
    `${indent}${PATCH_MARKER}`,
    `${indent}maven {`,
    `${indent}  url '${JITPACK_URL}'`,
    `${indent}  content {`,
    `${indent}    includeGroup '${BLURVIEW_GROUP}'`,
    `${indent}  }`,
    `${indent}}`,
    '',
  ].join('\n');
}

function buildCentralWithoutBlock(indent, ownLine) {
  if (!ownLine) {
    return `mavenCentral { content { excludeGroup '${BLURVIEW_GROUP}' } }`;
  }
  return [
    'mavenCentral {',
    `${indent}  content {`,
    `${indent}    excludeGroup '${BLURVIEW_GROUP}'`,
    `${indent}  }`,
    `${indent}}`,
  ].join('\n');
}

function buildCentralWithBlock(contents, match, excludeStatement) {
  const { index, statementEnd, blockStart, blockEnd } = match;
  const statement = contents.slice(index, statementEnd);
  const closePos = blockEnd - 1;

  const contentIndex = findCodeIdentifier(contents, 'content', blockStart + 1, closePos);
  if (contentIndex !== -1) {
    let cursor = contentIndex + 'content'.length;
    while (cursor < contents.length && (contents[cursor] === ' ' || contents[cursor] === '\t')) {
      cursor += 1;
    }
    if (contents[cursor] === '(') {
      const parenEnd = findMatching(contents, cursor, '(', ')');
      if (parenEnd !== -1 && parenEnd < closePos) {
        let afterParen = parenEnd;
        while (
          afterParen < contents.length &&
          (contents[afterParen] === ' ' || contents[afterParen] === '\t')
        ) {
          afterParen += 1;
        }
        cursor = contents[afterParen] === '{' ? afterParen : -1;
      } else {
        cursor = -1;
      }
    }
    if (cursor !== -1 && contents[cursor] === '{') {
      const contentEnd = findMatching(contents, cursor, '{', '}');
      if (contentEnd !== -1 && contentEnd <= blockEnd) {
        const innerClosePos = contentEnd - 1;
        const innerText = contents.slice(cursor + 1, innerClosePos);
        const closeLineStart = contents.lastIndexOf('\n', innerClosePos - 1) + 1;
        const closeLinePrefix = contents.slice(closeLineStart, innerClosePos);
        let insertAt;
        let insertText;
        if (/^[ \t]*$/.test(closeLinePrefix)) {
          insertAt = closeLineStart;
          insertText = `${closeLinePrefix}  ${excludeStatement}\n`;
        } else {
          insertAt = innerClosePos;
          insertText =
            innerText.trim().length > 0 ? `; ${excludeStatement} ` : ` ${excludeStatement} `;
        }
        return (
          statement.slice(0, insertAt - index) +
          insertText +
          statement.slice(insertAt - index)
        );
      }
    }
  }

  // No content block inside mavenCentral { ... }: add one before its closing brace.
  const closeLineStart = contents.lastIndexOf('\n', closePos - 1) + 1;
  const closeLinePrefix = contents.slice(closeLineStart, closePos);
  let insertAt;
  let insertText;
  if (/^[ \t]*$/.test(closeLinePrefix)) {
    insertAt = closeLineStart;
    insertText = `${closeLinePrefix}  content {\n${closeLinePrefix}    ${excludeStatement}\n${closeLinePrefix}  }\n`;
  } else {
    insertAt = closePos;
    const innerText = contents.slice(blockStart + 1, closePos);
    insertText =
      (innerText.trim().length > 0 ? '; ' : ' ') +
      `content { ${excludeStatement} } `;
  }
  return (
    statement.slice(0, insertAt - index) +
    insertText +
    statement.slice(insertAt - index)
  );
}

/**
 * Patches Groovy Gradle contents: adds a group-scoped JitPack repository
 * before every mavenCentral() declaration and excludes com.github.Dimezis
 * from mavenCentral().
 */
function transformGradle(contents) {
  if (typeof contents !== 'string' || !contents.includes('mavenCentral')) {
    return contents;
  }

  const matches = [];
  let searchFrom = 0;
  while (searchFrom < contents.length) {
    const index = findCodeIdentifier(contents, 'mavenCentral', searchFrom);
    if (index === -1) break;
    const parsed = parseMavenCentralAt(contents, index);
    if (!parsed) {
      searchFrom = index + 'mavenCentral'.length;
      continue;
    }
    matches.push(parsed);
    searchFrom = parsed.statementEnd;
  }
  if (matches.length === 0) return contents;

  const excludeStatement = `excludeGroup '${BLURVIEW_GROUP}'`;
  let output = '';
  let cursor = 0;
  let previousStatementEnd = 0;

  for (const match of matches) {
    const { index, statementEnd, blockStart, blockEnd } = match;
    const lineStart = contents.lastIndexOf('\n', index - 1) + 1;
    const prefix = contents.slice(lineStart, index);
    const ownLine = /^[ \t]*$/.test(prefix);
    const indent = ownLine ? prefix : '';
    const insertionPoint = ownLine ? lineStart : index;
    const beforeText = contents.slice(previousStatementEnd, insertionPoint);
    const needsRepo = !hasScopedJitpack(beforeText);

    output += contents.slice(cursor, insertionPoint);
    if (needsRepo) output += buildRepoInsertion(indent, ownLine);
    if (ownLine) output += indent;

    const hasBlock = blockStart !== -1;
    if (hasBlock && hasExcludeGroup(contents.slice(blockStart, blockEnd))) {
      output += contents.slice(index, statementEnd);
    } else if (!hasBlock) {
      output += buildCentralWithoutBlock(indent, ownLine);
    } else {
      output += buildCentralWithBlock(contents, match, excludeStatement);
    }

    cursor = statementEnd;
    previousStatementEnd = statementEnd;
  }

  output += contents.slice(cursor);
  return output;
}

/** Only patch settings.gradle when dependencyResolutionManagement has repositories. */
function transformSettingsGradle(contents) {
  if (
    typeof contents !== 'string' ||
    !contents.includes('dependencyResolutionManagement')
  ) {
    return contents;
  }
  const index = findCodeIdentifier(contents, 'dependencyResolutionManagement', 0);
  if (index === -1) return contents;

  let cursor = index + 'dependencyResolutionManagement'.length;
  while (cursor < contents.length && /\s/.test(contents[cursor])) cursor += 1;
  if (contents[cursor] !== '{') return contents;

  const blockEnd = findMatching(contents, cursor, '{', '}');
  if (blockEnd === -1) return contents;
  if (findCodeIdentifier(contents, 'repositories', cursor + 1, blockEnd - 1) === -1) {
    return contents;
  }

  const block = contents.slice(cursor, blockEnd);
  const transformed = transformGradle(block);
  if (transformed === block) return contents;
  return contents.slice(0, cursor) + transformed + contents.slice(blockEnd);
}

function withBlurViewRepo(config) {
  config = withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language === 'groovy') {
      cfg.modResults.contents = transformGradle(cfg.modResults.contents);
    }
    return cfg;
  });

  config = withSettingsGradle(config, (cfg) => {
    if (cfg.modResults.language === 'groovy') {
      cfg.modResults.contents = transformSettingsGradle(cfg.modResults.contents);
    }
    return cfg;
  });

  return config;
}

module.exports = withBlurViewRepo;
