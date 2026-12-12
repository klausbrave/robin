import { defineConfig } from 'vite';

// Vite serves /public files literally during development. Directory requests
// otherwise hit its SPA fallback and show another copy of the viewer.
function notebookIndex(request, response, next) {
  const url = request.url || '/';
  const path = url.split('?')[0];
  if (path === '/notebook') {
    response.writeHead(308, { Location: '/notebook/' + url.slice(path.length) });
    response.end();
    return;
  }
  if (path === '/notebook/') request.url = '/notebook/index.html' + url.slice(path.length);
  next();
}

export default defineConfig({
  base: './',
  plugins: [{
    name: 'notebook-directory-index',
    configureServer(server) {
      server.middlewares.use(notebookIndex);
    },
  }],
});
