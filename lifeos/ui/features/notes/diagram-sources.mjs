import { markdown } from './markdown-engine.mjs';

export function diagramSources(source) {
  if (!/mermaid/i.test(source)) return [];
  const blocks = [];
  markdown.walkTokens(markdown.lexer(source || ''), (token) => {
    if (
      token.type === 'code' &&
      token.lang?.trim().toLowerCase() === 'mermaid' &&
      blocks.length < 8
    )
      blocks.push(token.text);
  });
  return blocks;
}
