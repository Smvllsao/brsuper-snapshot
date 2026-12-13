// ==UserScript==
// @name         BRSUPER HUB — Snapshot Extractor
// @namespace    brsuper-snapshot
// @version      1.1.0
// @description  Captura páginas reais (IXC, Withub, WhatsApp) para o Playground de testes
// @author       BRSUPER
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '1.1.0';
  const API_BASE = 'https://brsuper-snapshot.vercel.app';
  const BTN_ID = 'brhub-snap-btn';
  const PANEL_ID = 'brhub-snap-panel';

  // ============ ESTILOS ============
  GM_addStyle(`
    #${BTN_ID}{
      position:fixed;right:18px;bottom:18px;z-index:2147483647;
      padding:10px 18px;background:linear-gradient(135deg,#5b8cff,#22d3ee);
      color:#fff;border:none;border-radius:10px;cursor:pointer;
      font:600 13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      box-shadow:0 8px 24px rgba(91,140,255,.4);
      transition:transform .15s;
    }
    #${BTN_ID}:hover{transform:translateY(-2px)}
    #${BTN_ID}:disabled{opacity:.6;cursor:wait;transform:none}
    #${PANEL_ID}{
      display:none;position:fixed;right:18px;bottom:68px;z-index:2147483647;
      width:360px;background:#0f131b;border:1px solid #1e2530;border-radius:14px;
      padding:16px;color:#e6ebf2;
      font:400 12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      box-shadow:0 24px 60px -18px rgba(0,0,0,.85);
    }
    #${PANEL_ID}.show{display:block}
    #${PANEL_ID} h3{margin:0 0 12px;font-size:14px;color:#fff}
    #${PANEL_ID} label{display:block;margin:10px 0 4px;color:#9aa6bb;font-size:11px;font-weight:600}
    #${PANEL_ID} input[type=text]{
      width:100%;padding:8px 10px;background:#05070b;border:1px solid #1e2530;
      border-radius:8px;color:#e6ebf2;font:12px Consolas,ui-monospace,monospace;
      box-sizing:border-box;
    }
    #${PANEL_ID} input[type=text]:focus,
    #${PANEL_ID} input[type=password]:focus{outline:none;border-color:#5b8cff}
    #${PANEL_ID} .opt{display:flex;align-items:center;gap:6px;margin:6px 0;color:#9aa6bb;font-size:11px}
    #${PANEL_ID} .actions{display:flex;gap:8px;margin-top:14px}
    #${PANEL_ID} button{
      flex:1;padding:9px;border:none;border-radius:8px;cursor:pointer;
      font:600 12px -apple-system,sans-serif;
    }
    #${PANEL_ID} .primary{background:linear-gradient(135deg,#5b8cff,#22d3ee);color:#fff}
    #${PANEL_ID} .secondary{background:#05070b;border:1px solid #1e2530;color:#e6ebf2}
    #brhub-snap-progress{
      margin-top:12px;max-height:140px;overflow-y:auto;
      font:11px/1.5 Consolas,monospace;color:#7d8aa0;
    }
    #brhub-snap-progress div{padding:1px 0}
    #brhub-snap-progress .ok{color:#4ade80}
    #brhub-snap-progress .err{color:#f87171}
  `);

  // ============ UI ============
  let btn, panel, progress;

  function buildUI() {
    btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.textContent = '📸 Snapshot';
    btn.onclick = togglePanel;
    document.body.appendChild(btn);

    panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <h3>📸 Extrator v${VERSION}</h3>
      <label>Nome do snapshot</label>
      <input type="text" id="snap-name" placeholder="ixc_busca_cliente">
      <label>URL base (para links relativos)</label>
      <input type="text" id="snap-base" value="${location.origin}">
      <label>Token de ingestão da API</label>
      <input type="password" id="snap-token" autocomplete="off" placeholder="Cole seu SNAPSHOT_INGEST_TOKEN">
      <div class="opt"><input type="checkbox" id="opt-api" checked><span>Enviar para API / Supabase</span></div>
      <div class="opt"><input type="checkbox" id="opt-download" checked><span>Baixar cópia local</span></div>
      <div class="opt"><input type="checkbox" id="opt-img" checked><span>Inlinar imagens em base64</span></div>
      <div class="opt"><input type="checkbox" id="opt-css" checked><span>Inlinar CSS externo</span></div>
      <div class="opt"><input type="checkbox" id="opt-strip"><span>Remover scripts (recomendado p/ SPA)</span></div>
      <div class="opt"><input type="checkbox" id="opt-canvas"><span>Exportar &lt;canvas&gt; como PNG</span></div>
      <div class="opt"><input type="checkbox" id="opt-manifest" checked><span>Gerar manifesto de seletores (.manifest.json)</span></div>
      <div class="actions">
        <button class="primary" id="snap-go">Capturar</button>
        <button class="secondary" id="snap-close">Fechar</button>
      </div>
      <div id="brhub-snap-progress"></div>
    `;
    document.body.appendChild(panel);
    progress = document.getElementById('brhub-snap-progress');

    document.getElementById('snap-close').onclick = () => panel.classList.remove('show');
    document.getElementById('snap-go').onclick = run;
    const tokenInput = document.getElementById('snap-token');
    try { tokenInput.value = GM_getValue('brhub_snapshot_ingest_token', ''); } catch {}
    tokenInput.addEventListener('change', () => {
      try { GM_setValue('brhub_snapshot_ingest_token', tokenInput.value.trim()); } catch {}
    });
  }

  function togglePanel() {
    panel.classList.toggle('show');
    if (panel.classList.contains('show') && !document.getElementById('snap-name').value) {
      const host = location.hostname.replace(/\./g, '_');
      const path = location.pathname.replace(/[^a-z0-9]/gi, '_').slice(0, 40);
      document.getElementById('snap-name').value = `${host}${path}`;
    }
  }

  function log(msg, cls) {
    if (!progress) return;
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = '› ' + msg;
    progress.appendChild(d);
    progress.scrollTop = progress.scrollHeight;
    console.log('[Snapshot]', msg);
  }

  // ============ UTILS ============
  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function fetchB64(url) {
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET', url, responseType: 'arraybuffer', timeout: 15000,
        onload: (r) => {
          if (r.status === 200 && r.response) {
            try { resolve(bufToB64(r.response)); } catch { resolve(null); }
          } else resolve(null);
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null)
      });
    });
  }

  function fetchText(url) {
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 15000,
        onload: (r) => resolve(r.status === 200 ? r.responseText : null),
        onerror: () => resolve(null),
        ontimeout: () => resolve(null)
      });
    });
  }

  function resolveUrl(rel, base) {
    try { return new URL(rel, base).href; } catch { return rel; }
  }

  async function inlineCssUrls(css, base) {
    const re = /url\((['"]?)([^'")]+)\1\)/g;
    let out = css, m;
    const pending = [];
    while ((m = re.exec(css)) !== null) {
      const full = m[0], url = m[2];
      if (url.startsWith('data:')) continue;
      pending.push({ full, url: resolveUrl(url, base) });
    }
    for (const p of pending) {
      const b64 = await fetchB64(p.url);
      if (b64) out = out.split(p.full).join(`url("data:image/*;base64,${b64}")`);
    }
    return out;
  }

  // ============ MANIFESTO DE SELETORES ============
  function buildManifest(doc, name, url) {
    const manifest = {
      name,
      url,
      capturedAt: new Date().toISOString(),
      version: VERSION,
      forms: [],
      buttons: [],
      inputs: [],
      tables: [],
      iframes: [],
      canvas: []
    };

    doc.querySelectorAll('form').forEach((f) => {
      const entry = {
        id: f.id || null,
        name: f.name || null,
        action: f.action || null,
        method: (f.method || 'get').toUpperCase(),
        class: f.className || null,
        inputs: []
      };
      f.querySelectorAll('input, select, textarea, button').forEach((inp) => {
        entry.inputs.push({
          tag: inp.tagName.toLowerCase(),
          id: inp.id || null,
          name: inp.name || null,
          type: inp.type || null,
          placeholder: inp.placeholder || null,
          required: inp.required || false,
          value: inp.type === 'hidden' ? null : (inp.value || null)
        });
      });
      manifest.forms.push(entry);
    });

    doc.querySelectorAll('button, input[type=submit], input[type=button], a.btn, .btn').forEach((b) => {
      manifest.buttons.push({
        text: (b.textContent || b.value || '').trim().slice(0, 60) || null,
        id: b.id || null,
        class: b.className || null,
        type: b.type || null,
        disabled: b.disabled || false
      });
    });

    doc.querySelectorAll('input:not(form input), select:not(form select), textarea:not(form textarea)').forEach((i) => {
      manifest.inputs.push({
        tag: i.tagName.toLowerCase(),
        id: i.id || null,
        name: i.name || null,
        type: i.type || null,
        placeholder: i.placeholder || null
      });
    });

    doc.querySelectorAll('table').forEach((t) => {
      const headers = [];
      t.querySelectorAll('thead th, thead td').forEach((h) => headers.push(h.textContent.trim()));
      manifest.tables.push({
        id: t.id || null,
        class: t.className || null,
        rows: t.querySelectorAll('tbody tr').length,
        headers
      });
    });

    doc.querySelectorAll('iframe').forEach((f) => {
      manifest.iframes.push({ src: f.src || null, id: f.id || null, class: f.className || null });
    });

    doc.querySelectorAll('canvas').forEach((c) => {
      manifest.canvas.push({ id: c.id || null, class: c.className || null, w: c.width, h: c.height });
    });

    return manifest;
  }


  // ============ API INGEST ============ 
  function gmRequest(options) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        ...options,
        timeout: 60000,
        onload: (response) => {
          if (response.status >= 200 && response.status < 300) {
            resolve(response);
          } else {
            reject(new Error(`HTTP ${response.status}: ${String(response.responseText || '').slice(0, 300)}`));
          }
        },
        onerror: () => reject(new Error('Falha de rede na requisição.')),
        ontimeout: () => reject(new Error('Tempo limite da requisição excedido.'))
      });
    });
  }

  async function apiPost(path, token, payload) {
    const response = await gmRequest({
      method: 'POST',
      url: API_BASE + path,
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      data: JSON.stringify(payload)
    });
    try { return JSON.parse(response.responseText || '{}'); }
    catch { throw new Error('A API retornou uma resposta inválida.'); }
  }

  async function uploadSignedFile(upload, blob, label) {
    if (!upload || !upload.url) throw new Error('URL assinada ausente para ' + label + '.');
    log('Enviando ' + label + ' ao Storage...');
    await gmRequest({
      method: 'PUT',
      url: upload.url,
      headers: { 'Content-Type': upload.contentType || blob.type },
      data: blob
    });
    log('✓ ' + label + ' enviado (' + (blob.size / 1024).toFixed(1) + ' KB)', 'ok');
  }

  async function sendSnapshotToApi(opts, htmlBlob, manifestBlob) {
    const token = document.getElementById('snap-token').value.trim();
    if (!token) throw new Error('Informe o token de ingestão antes de enviar para a API.');

    const payload = {
      name: opts.name,
      sourceUrl: location.href,
      capturedAt: new Date().toISOString(),
      extractorVersion: VERSION,
      htmlBytes: htmlBlob.size,
      manifestBytes: manifestBlob ? manifestBlob.size : null
    };

    log('Solicitando sessão de upload à API...');
    const initialized = await apiPost('/api/snapshots/init', token, payload);
    if (!initialized.snapshotId || !initialized.uploads || !initialized.uploads.html) {
      throw new Error(initialized.message || initialized.error || 'A API não retornou os dados de upload.');
    }

    await uploadSignedFile(initialized.uploads.html, htmlBlob, 'HTML');
    if (manifestBlob) {
      await uploadSignedFile(initialized.uploads.manifest, manifestBlob, 'manifesto');
    }

    log('Confirmando snapshot na API...');
    const completed = await apiPost('/api/snapshots/complete', token, {
      snapshotId: initialized.snapshotId,
      htmlUploaded: true,
      manifestUploaded: Boolean(manifestBlob)
    });

    if (completed.status !== 'ready') {
      throw new Error(completed.message || completed.error || 'A API não confirmou o snapshot.');
    }
    log('✓ Snapshot ' + initialized.snapshotId + ' salvo como ready.', 'ok');
    return initialized.snapshotId;
  }

  // ============ PIPELINE ============
  async function run() {
    const goBtn = document.getElementById('snap-go');
    goBtn.disabled = true;
    goBtn.textContent = 'Capturando...';
    progress.innerHTML = '';

    const opts = {
      name: document.getElementById('snap-name').value.trim() || 'snapshot',
      base: document.getElementById('snap-base').value.trim() || location.origin,
      images: document.getElementById('opt-img').checked,
      css: document.getElementById('opt-css').checked,
      strip: document.getElementById('opt-strip').checked,
      canvas: document.getElementById('opt-canvas').checked,
      manifest: document.getElementById('opt-manifest').checked,
      sendApi: document.getElementById('opt-api').checked,
      localDownload: document.getElementById('opt-download').checked
    };

    try {
      if (!opts.sendApi && !opts.localDownload) {
        throw new Error('Ative o envio para API ou o download local.');
      }
      const { html, manifest } = await capture(opts);
      const htmlBlob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const manifestBlob = manifest
        ? new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json;charset=utf-8' })
        : null;

      if (opts.localDownload) {
        download(`${opts.name}.html`, htmlBlob, 'text/html');
        log(`💾 HTML preparado para download (${(htmlBlob.size / 1024).toFixed(1)} KB)`, 'ok');
        if (manifestBlob) {
          download(`${opts.name}.manifest.json`, manifestBlob, 'application/json');
          log(`💾 Manifesto preparado (${manifest.forms.length} forms, ${manifest.buttons.length} botões)`, 'ok');
        }
      }

      if (opts.sendApi) {
        const snapshotId = await sendSnapshotToApi(opts, htmlBlob, manifestBlob);
        log('🌐 Envio concluído. ID: ' + snapshotId, 'ok');
      }
      log('✅ Pronto!', 'ok');
    } catch (e) {
      log('❌ ' + e.message, 'err');
      console.error(e);
    } finally {
      goBtn.disabled = false;
      goBtn.textContent = 'Capturar';
    }
  }

  async function capture(opts) {
    log('Clonando DOM...');
    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll(`#${BTN_ID}, #${PANEL_ID}`).forEach((e) => e.remove());

    if (opts.strip) {
      log('Removendo scripts e handlers inline...');
      clone.querySelectorAll('script').forEach((s) => s.remove());
      clone.querySelectorAll('*').forEach((el) => {
        for (const attr of Array.from(el.attributes || [])) {
          if (attr.name.startsWith('on')) el.removeAttribute(attr.name);
        }
      });
    }

    if (opts.css) {
      log('Inlinando CSS externo...');
      const links = Array.from(clone.querySelectorAll('link[rel~="stylesheet"][href]'));
      for (const link of links) {
        const abs = resolveUrl(link.getAttribute('href'), opts.base);
        const css = await fetchText(abs);
        if (!css) continue;
        const processed = opts.images ? await inlineCssUrls(css, abs) : css;
        const style = clone.ownerDocument.createElement('style');
        style.textContent = processed;
        style.setAttribute('data-src', abs);
        link.replaceWith(style);
        log('  ✓ ' + abs.split('/').pop(), 'ok');
      }
      if (opts.images) {
        const styles = Array.from(clone.querySelectorAll('style'));
        for (const st of styles) {
          st.textContent = await inlineCssUrls(st.textContent, opts.base);
        }
      }
    }

    if (opts.images) {
      log('Inlinando imagens...');
      const imgs = Array.from(clone.querySelectorAll('img'));
      for (const img of imgs) {
        const candidates = ['src', 'data-src', 'data-lazy-src', 'data-original', 'data-lazy'];
        let src = null;
        for (const a of candidates) {
          const v = img.getAttribute(a);
          if (v && !v.startsWith('data:')) { src = v; break; }
        }
        if (src) {
          const abs = resolveUrl(src, opts.base);
          const b64 = await fetchB64(abs);
          if (b64) {
            img.setAttribute('src', 'data:image/*;base64,' + b64);
            candidates.forEach((a) => { if (a !== 'src') img.removeAttribute(a); });
            log('  ✓ ' + abs.split('/').pop(), 'ok');
          }
        }
        const srcset = img.getAttribute('srcset');
        if (srcset) {
          const parts = srcset.split(',').map((p) => {
            const [u, s] = p.trim().split(/\s+/);
            return { u, s };
          });
          const inlined = await Promise.all(parts.map(async (p) => {
            if (!p.u || p.u.startsWith('data:')) return `${p.u} ${p.s || ''}`.trim();
            const abs = resolveUrl(p.u, opts.base);
            const b64 = await fetchB64(abs);
            return b64 ? `data:image/*;base64,${b64} ${p.s || ''}`.trim() : `${p.u} ${p.s || ''}`.trim();
          }));
          img.setAttribute('srcset', inlined.join(', '));
        }
      }
    }

    if (opts.canvas) {
      log('Exportando canvas...');
      const orig = document.querySelectorAll('canvas');
      const cl = clone.querySelectorAll('canvas');
      for (let i = 0; i < orig.length && i < cl.length; i++) {
        try {
          const dataUrl = orig[i].toDataURL('image/png');
          const img = clone.ownerDocument.createElement('img');
          img.src = dataUrl;
          img.width = orig[i].width;
          img.height = orig[i].height;
          img.style.cssText = orig[i].style.cssText;
          cl[i].replaceWith(img);
        } catch { /* canvas tainted */ }
      }
    }

    log('Inserindo metadados...');
    const head = clone.querySelector('head') || clone.insertBefore(
      clone.ownerDocument.createElement('head'), clone.firstChild
    );
    const baseEl = clone.ownerDocument.createElement('base');
    baseEl.href = opts.base;
    head.insertBefore(baseEl, head.firstChild);

    const meta = clone.ownerDocument.createElement('meta');
    meta.name = 'brhub-snapshot';
    meta.content = JSON.stringify({
      name: opts.name, url: location.href,
      capturedAt: new Date().toISOString(), version: VERSION
    });
    head.appendChild(meta);

    clone.querySelectorAll('title').forEach((t) => t.remove());
    const title = clone.ownerDocument.createElement('title');
    title.textContent = `[SNAPSHOT] ${opts.name}`;
    head.appendChild(title);

    const doctype = document.doctype
      ? `<!DOCTYPE ${document.doctype.name}${document.doctype.publicId ? ` PUBLIC "${document.doctype.publicId}"` : ''}>`
      : '<!DOCTYPE html>';

    const html = doctype + '\n' + clone.outerHTML;
    const manifest = opts.manifest ? buildManifest(clone, opts.name, location.href) : null;
    return { html, manifest };
  }

  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 800);
  }

  // ============ INIT ============
  function init() {
    if (window.top !== window.self) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', buildUI, { once: true });
    } else {
      buildUI();
    }
    try {
      GM_registerMenuCommand('📸 Capturar snapshot desta página', () => {
        if (!panel) buildUI();
        panel.classList.add('show');
      });
    } catch (e) {}
  }

  init();
})();