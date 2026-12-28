import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function localJsonPersistencePlugin(): Plugin {
  const registerJsonPost = (
    middlewares: { use: (route: string, fn: (req: any, res: any) => void) => void },
    route: string,
    relTarget: string
  ) => {
    middlewares.use(route, (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer | string) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          const target = path.resolve(process.cwd(), relTarget);
          fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, path: relTarget }));
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      });
    });
  };

  return {
    name: 'local-json-persistence',
    configureServer(server) {
      registerJsonPost(server.middlewares, '/__save-scene-config', 'src/data/sceneConfig.json');
    },
  };
}

type RuleMap = Record<string, { all?: Record<string, string>; mobile?: Record<string, string> }>;

function formatOverridesCss(rules: RuleMap): string {
  const desktopBlocks: string[] = [];
  const mobileBlocks: string[] = [];

  for (const [selector, scopes] of Object.entries(rules)) {
    if (scopes.all && Object.keys(scopes.all).length > 0) {
      const decls = Object.entries(scopes.all)
        .filter(([, v]) => String(v).trim() !== '')
        .map(([k, v]) => `  ${k}: ${String(v).trim()} !important;`)
        .join('\n');
      if (decls) desktopBlocks.push(`${selector} {\n${decls}\n}`);
    }
    if (scopes.mobile && Object.keys(scopes.mobile).length > 0) {
      const decls = Object.entries(scopes.mobile)
        .filter(([, v]) => String(v).trim() !== '')
        .map(([k, v]) => `    ${k}: ${String(v).trim()} !important;`)
        .join('\n');
      if (decls) mobileBlocks.push(`  ${selector} {\n${decls}\n  }`);
    }
  }

  let body = desktopBlocks.join('\n\n');
  if (mobileBlocks.length > 0) {
    body += `${body ? '\n\n' : ''}@media (max-width: 640px) {\n${mobileBlocks.join('\n\n')}\n}`;
  }
  const meta = JSON.stringify(rules);
  return `/* Dev 視覺化 CSS 編輯器自動儲存檔（請勿手動刪除開頭註解） */\n/* @dev-css-rules: ${meta} */\n${body ? `\n${body}\n` : ''}`;
}

function devCssEditorPlugin(): Plugin {
  const target = path.resolve(process.cwd(), 'src/styles.overrides.css');
  return {
    name: 'dev-css-editor',
    configureServer(server) {
      server.middlewares.use('/__dev-css-editor/rules', (_req, res) => {
        let rules: RuleMap = {};
        if (fs.existsSync(target)) {
          const content = fs.readFileSync(target, 'utf8');
          const m = content.match(/\/\*\s*@dev-css-rules:\s*(\{[\s\S]*?\})\s*\*\//);
          if (m) {
            try {
              rules = JSON.parse(m[1]);
            } catch {
              rules = {};
            }
          }
        }
        res.setHeader('Content-Type', 'application/json');
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, rules }));
      });

      server.middlewares.use('/__dev-css-editor/save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer | string) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const rules: RuleMap = parsed?.rules && typeof parsed.rules === 'object' ? parsed.rules : {};
            fs.writeFileSync(target, formatOverridesCss(rules), 'utf8');
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, path: 'src/styles.overrides.css' }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/__dev-css-editor/save-text', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer | string) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const oldText = String(parsed?.oldText ?? '').trim();
            const newText = String(parsed?.newText ?? '').trim();
            if (!oldText || !newText || oldText === newText) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: '文字未變更或為空' }));
              return;
            }

            const root = process.cwd();
            const files: string[] = [];
            const walk = (dir: string) => {
              for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                  if (entry.name !== 'node_modules' && entry.name !== 'dist') walk(full);
                } else if (/\.(tsx|ts|html)$/.test(entry.name) && entry.name !== 'DevCssEditor.tsx') {
                  files.push(full);
                }
              }
            };
            walk(path.join(root, 'src'));
            const indexHtml = path.join(root, 'index.html');
            if (fs.existsSync(indexHtml)) files.push(indexHtml);

            const variants = Array.from(new Set([oldText, oldText.replace(/&/g, '&amp;')]));
            const matches: Array<{ file: string; variant: string; count: number }> = [];

            for (const file of files) {
              const content = fs.readFileSync(file, 'utf8');
              for (const v of variants) {
                const parts = content.split(v);
                if (parts.length > 1) {
                  matches.push({ file, variant: v, count: parts.length - 1 });
                  break;
                }
              }
            }

            const totalHits = matches.reduce((acc, m) => acc + m.count, 0);
            res.setHeader('Content-Type', 'application/json');

            if (totalHits === 0) {
              res.statusCode = 404;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: '原始碼找不到完全相符的靜態文字（可能是動態組合文字）',
                })
              );
              return;
            }
            if (totalHits > 1) {
              const relList = matches.map((m) => path.relative(root, m.file)).join(', ');
              res.statusCode = 409;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: `找到 ${totalHits} 處相同文字（${relList}），為防誤改請手動編輯`,
                })
              );
              return;
            }

            const hit = matches[0];
            const content = fs.readFileSync(hit.file, 'utf8');
            const replacement = hit.variant.includes('&amp;') ? newText.replace(/&/g, '&amp;') : newText;
            fs.writeFileSync(hit.file, content.replace(hit.variant, replacement), 'utf8');
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, file: path.relative(root, hit.file) }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const isPlayerMode = mode === 'player' || mode === 'production';
  return {
    plugins: isPlayerMode ? [react()] : [react(), localJsonPersistencePlugin(), devCssEditorPlugin()],
    define: {
      'import.meta.env.VITE_APP_MODE': JSON.stringify(isPlayerMode ? 'player' : 'dev'),
    },
    server: {
      port: isPlayerMode ? 5179 : 5178,
      strictPort: false,
      allowedHosts: ['.trycloudflare.com'],
    },
  };
});
