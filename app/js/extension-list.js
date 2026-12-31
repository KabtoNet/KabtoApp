// extension-list.js: MCP programs that people can add from a list. Facts only; the sentences are in words.js, extensions.list.items.
// Read on 2026-12-30, and from 8444 on 2026-12-31, in the packages themselves, as npm serves them: README, package.json, license. Each was then started through
// `kabto bridge` on Linux:
//   tried: true      a tool was called and gave the right answer
//   tried: false     it started and told its tools. The service behind it was not reached: that needs a key, or a network we did not have
// Left out: servers on the web, because we could not confirm which of them accept calls from a web page.
// Before you add one: start it, call it, and read what it sends and where. Each has a port of its own, so that its address stays the same.

const npm = (id, port, name, by, license, line, more = {}) => ({ id, port, name, by, license, pack: line.match(/(?:@[\w-]+\/)?[\w-]+/)[0], line: `kabto bridge --port ${port} npx -y ${line}`, url: `http://localhost:${port}/mcp`, tried: false, ...more });

export const EXTENSION_LIST = [
  npm('files', 8431, 'Files in a folder', 'Model Context Protocol project', 'MIT', '@modelcontextprotocol/server-filesystem ./notes', { tried: true, folder: './notes' }),
  npm('memory', 8432, 'Memory', 'Model Context Protocol project', 'MIT', '@modelcontextprotocol/server-memory', { tried: true }),
  npm('obsidian', 8433, 'Obsidian notes (MCPVault)', 'bitbonsai', 'MIT', '@bitbonsai/mcpvault ./vault', { tried: true, folder: './vault' }),
  npm('browser', 8434, 'A browser (Playwright)', 'Microsoft', 'Apache-2.0', '@playwright/mcp --isolated', { tried: true }),
  npm('chrome', 8435, 'Chrome developer tools', 'Google', 'BSD-3-Clause', 'chrome-devtools-mcp --isolated --no-usage-statistics', { tried: true }),
  npm('eslint', 8436, 'ESLint', 'ESLint project', 'Apache-2.0', '@eslint/mcp', { tried: true }),
  npm('everything', 8437, 'Test server', 'Model Context Protocol project', 'MIT', '@modelcontextprotocol/server-everything', { tried: true }),
  npm('excel', 8444, 'Excel files', 'Kazuki Negoro', 'MIT', '@negokaz/excel-mcp-server', { tried: true }),
  npm('context7', 8438, 'Library docs (Context7)', 'Upstash', 'MIT', '@upstash/context7-mcp'),
  npm('charts', 8439, 'Charts (AntV)', 'AntV', 'MIT', '@antv/mcp-server-chart'),
  npm('shadcn', 8445, 'shadcn/ui', 'shadcn', 'MIT', 'shadcn mcp'),
  npm('exa', 8446, 'Exa search', 'Exa Labs', 'MIT', 'exa-mcp-server', { key: 'EXA_API_KEY' }),
  npm('perplexity', 8447, 'Perplexity', 'Perplexity', 'MIT', '@perplexity-ai/mcp-server', { key: 'PERPLEXITY_API_KEY' }),
  npm('airtable', 8448, 'Airtable', 'Adam Jones', 'MIT', 'airtable-mcp-server', { key: 'AIRTABLE_API_KEY' }),
  npm('brave', 8440, 'Brave Search', 'Brave Software', 'MIT', '@brave/brave-search-mcp-server', { key: 'BRAVE_API_KEY' }),
  npm('tavily', 8441, 'Tavily search', 'Tavily', 'MIT', 'tavily-mcp', { key: 'TAVILY_API_KEY' }),
  npm('notion', 8442, 'Notion', 'Notion', 'MIT', '@notionhq/notion-mcp-server', { key: 'NOTION_TOKEN' }),
  npm('mongodb', 8443, 'MongoDB, read only', 'MongoDB', 'Apache-2.0', 'mongodb-mcp-server --readOnly --telemetry disabled', { key: 'MDB_MCP_CONNECTION_STRING' }),
];

// What `kabto bridge` prints, pasted whole: its address and its token. With --config it prints several addresses: then only the token is clear.
export function readBridge(text) {
  const all = new Set(text.match(/\bhttp:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}(?:\/[\w.-]{1,64})?\/mcp\b/g)), url = all.size === 1 ? [...all][0] : undefined, token = /\bToken\s+([0-9a-f]{64})\b/.exec(text)?.[1];
  return url || token ? { url, token } : null;
}
