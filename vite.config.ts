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
