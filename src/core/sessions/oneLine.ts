/**
 * A text as the one line an agent gets, with `⏎` where its breaks were, and with no character that
 * could end the paste early or act as a key.
 */
export const oneLine = (text: string): string =>
  text
    .split(/\r\n?|\n/)
    .map((part) =>
      [...part]
        .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f)
        .join('')
        .trim(),
    )
    .filter(Boolean)
    .join(' ⏎ ');
