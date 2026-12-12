import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';

// Exercise the same public directory as the viewer's visible notebook links.
test('the dev server opens the notebook directory instead of the SPA shell', async () => {
  const server = await createServer({
    logLevel:'error', optimizeDeps:{ noDiscovery:true, include:[] },
    server:{ host:'127.0.0.1', port:0, hmr:false, watch:null }
  });
  try {
    await server.listen();
    const base=server.resolvedUrls.local[0];
    const expected=await readFile(new URL('../public/notebook/index.html',import.meta.url),'utf8');
    assert.match(expected,/id="quality"/);
    const response=await fetch(base+'notebook?view=credits');
    assert.equal(response.url,base+'notebook/?view=credits');
    assert.equal(await response.text(),expected);
    assert.equal(await (await fetch(base+'notebook/')).text(),expected);
    assert.match(await (await fetch(base)).text(),/class="notebook-link"/);
  } finally {
    await server.close();
  }
});
