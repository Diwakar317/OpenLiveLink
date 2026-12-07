import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'fs';
import path from 'path';

// Custom plugin to serve Vercel API routes locally during `vite dev`
const vercelApiPlugin = () => ({
  name: 'vercel-api-server',
  configureServer(server) {
    const env = loadEnv('development', process.cwd(), '');
    Object.assign(process.env, env);

    const apiRoot = path.resolve(process.cwd(), 'api');

    server.middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith('/api/')) {
        next();
        return;
      }

      try {
        const urlObj = new URL(req.url, 'http://localhost');
        const relativeApiPath = urlObj.pathname.replace(/^\/api\/?/, '');
        const apiPath = path.resolve(apiRoot, `${relativeApiPath}.js`);

        if (!apiPath.startsWith(apiRoot + path.sep) || !fs.existsSync(apiPath)) {
          next();
          return;
        }

        let body = '';
        req.on('data', (chunk) => { body += chunk.toString(); });
        req.on('end', async () => {
          try {
            if (body) {
              try {
                req.body = JSON.parse(body);
              } catch {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Invalid JSON request body' }));
                return;
              }
            } else {
              req.body = {};
            }

            req.query = Object.fromEntries(urlObj.searchParams);

            res.status = (code) => { res.statusCode = code; return res; };
            res.json = (data) => {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(data));
            };

            const moduleUrl = `file://${apiPath.replace(/\\/g, '/')}?update=${Date.now()}`;
            const apiModule = await import(moduleUrl);
            await apiModule.default(req, res);
          } catch (err) {
            console.error('API Error:', err);
            if (!res.writableEnded) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          }
        });
      } catch (err) {
        console.error('API Error:', err);
        if (!res.writableEnded) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
  }
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    vercelApiPlugin(),
  ],
});
