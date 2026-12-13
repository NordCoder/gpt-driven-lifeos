import { markdown } from './markdown-engine.mjs';

export function diagramSources(source) {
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
