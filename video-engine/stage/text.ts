export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    // A word wider than the line is broken between characters.
    let rest = [...word];
    while (rest.length > 1 && measure(rest.join('')) > maxWidth) {
      let length = rest.length - 1;
      while (length > 1 && measure(rest.slice(0, length).join('')) > maxWidth) length--;
      lines.push(rest.slice(0, length).join(''));
      rest = rest.slice(length);
    }
    line = rest.join('');
  }
  if (line) lines.push(line);
  return lines;
}
