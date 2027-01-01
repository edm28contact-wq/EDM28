(() => {
  const state = { products: [], lines: new Map() };

  const app = () => window.EDMAdmin;
  const host = () => app()?.$('stockList');

  const quantityLabel = (value) => {
    const number = Number(value || 0);
    return Number.isInteger(number) ? String(number) : number.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
  };

  const productByCode = (code) => state.products.find((product) =>
    String(product.barcode || '').trim() === code
    || String(product.reference || '').trim().toLowerCase() === code.toLowerCase()
  );

  const beep = () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.12);
      oscillator.addEventListener('ended', () => context.close().catch(() => {}), { once: true });
    } catch (_) {}
  };

  const focusScanner = () => {
    const input = app()?.$('stockScanInput');
    if (!input) return;
    input.focus();
    input.select();
  };

  const setStatus = (message, error = false) => {
    const node = app()?.$('stockStatus');
    if (!node) return;
    node.textContent = message;
    node.className = `status ${error ? 'error' : 'ok'}`;
  };

  const totalUnits = () => Array.from(state.lines.values()).reduce((sum, line) => sum + line.quantity, 0);

  const render = () => {
    const root = host();
    if (!root) return;

    const lines = Array.from(state.lines.values());
    const hasInvalidLine = lines.some((line) => line.quantity > Number(line.product.quantity || 0));

    root.innerHTML = `
      <div class="card" style="border:2px solid #155eef">
        <div class="top">
          <div>
            <h2>Sortie de stock</h2>
            <p class="muted">Scanne une pièce ou un consommable avec la douchette. Chaque scan ajoute une unité, comme une caisse.</p>
          </div>
          <span class="pill">${totalUnits()} unité(s)</span>
        </div>
        <div class="toolbar">
          <input id="stockScanInput" type="text" inputmode="none" autocomplete="off" placeholder="Scanner le code-barres puis Entrée" aria-label="Code-barres">
          <button id="stockScanButton" class="btn primary" type="button">Ajouter le scan</button>
        </div>
        <p class="muted">La douchette USB ou Bluetooth doit être configurée en mode clavier et envoyer Entrée après le code.</p>
        <div id="stockStatus" class="status hidden" aria-live="polite"></div>
        <div class="tablewrap">
          <table class="table" style="min-width:620px">
            <thead><tr><th>Produit</th><th>Référence / code</th><th>Stock disponible</th><th>Quantité</th><th>Action</th></tr></thead>
            <tbody>
              ${lines.length ? lines.map((line) => {
                const product = line.product;
                const invalid = line.quantity > Number(product.quantity || 0);
                return `<tr>
                  <td><strong>${app().esc(product.name)}</strong><br><span class="muted">${app().esc(product.unit)}</span></td>
                  <td>${app().esc(product.reference || '—')}<br><span class="muted">${app().esc(product.barcode)}</span></td>
                  <td>${quantityLabel(product.quantity)}</td>
                  <td><strong style="font-size:1.35rem;color:${invalid ? '#b42318' : '#067647'}">${line.quantity}</strong></td>
                  <td>
                    <div class="toolbar" style="margin:0;flex-wrap:nowrap">
                      <button class="btn success" type="button" data-stock-plus="${product.id}" aria-label="Ajouter une unité">+</button>
                      <button class="btn danger" type="button" data-stock-minus="${product.id}" aria-label="Retirer une unité">−</button>
                    </div>
                    ${invalid ? '<span class="muted" style="color:#b42318">Stock insuffisant</span>' : ''}
                  </td>
                </tr>`;
              }).join('') : '<tr><td colspan="5" class="muted">Aucun produit scanné.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="toolbar">
          <input id="stockExitNote" type="text" placeholder="Motif ou véhicule concerné (facultatif)" aria-label="Motif de sortie">
          <button id="stockValidateButton" class="btn success" type="button" ${!lines.length || hasInvalidLine ? 'disabled' : ''}>Valider la sortie</button>
          <button id="stockClearButton" class="btn ghost" type="button" ${!lines.length ? 'disabled' : ''}>Vider la liste</button>
        </div>
      </div>

      <div class="card" style="margin-top:14px">
        <div class="top">
          <div>
            <h2>Ajouter au catalogue</h2>
            <p class="muted">Nécessaire seulement pour un nouveau produit ou un nouveau code-barres.</p>
          </div>
        </div>
        <div class="grid2">
          <label class="field"><span>Code-barres</span><input id="stockNewBarcode" autocomplete="off"></label>
          <label class="field"><span>Référence interne (facultatif)</span><input id="stockNewReference" autocomplete="off"></label>
          <label class="field"><span>Nom du produit</span><input id="stockNewName" autocomplete="off"></label>
          <label class="field"><span>Unité</span><input id="stockNewUnit" value="unité" autocomplete="off"></label>
          <label class="field"><span>Stock initial</span><input id="stockNewQuantity" type="number" min="0" step="1" value="0"></label>
        </div>
        <button id="stockCreateButton" class="btn primary" type="button">Créer le produit</button>
      </div>
    `;

    bind();
  };

  const bind = () => {
    const scanInput = app()?.$('stockScanInput');
    const addScan = () => {
      const code = String(scanInput?.value || '').trim();
      if (scanInput) scanInput.value = '';
      if (!code) return focusScanner();
      const product = productByCode(code);
      if (!product) {
        setStatus(`Code « ${code} » absent du catalogue : aucune sortie enregistrée.`, true);
        focusScanner();
        return;
      }

      const line = state.lines.get(product.id) || { product, quantity: 0 };
      if (line.quantity >= Number(product.quantity || 0)) {
        setStatus(`Stock insuffisant pour « ${product.name} ».`, true);
        focusScanner();
        return;
      }

      line.quantity += 1;
      state.lines.set(product.id, line);
      beep();
      render();
      setStatus(`${product.name} ajouté : quantité ${line.quantity}.`);
      focusScanner();
    };

    scanInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addScan();
      }
    });
    app()?.$('stockScanButton')?.addEventListener('click', addScan);

    rootEvents();
  };

  const rootEvents = () => {
    const root = host();
    root?.querySelectorAll('[data-stock-plus]').forEach((button) => {
      button.addEventListener('click', () => {
        const line = state.lines.get(button.dataset.stockPlus);
        if (!line || line.quantity >= Number(line.product.quantity || 0)) {
          setStatus(`Stock insuffisant pour « ${line?.product?.name || 'ce produit'} ».`, true);
          return;
        }
        line.quantity += 1;
        render();
        focusScanner();
      });
    });
    root?.querySelectorAll('[data-stock-minus]').forEach((button) => {
      button.addEventListener('click', () => {
        const line = state.lines.get(button.dataset.stockMinus);
        if (!line) return;
        line.quantity -= 1;
        if (line.quantity <= 0) state.lines.delete(button.dataset.stockMinus);
        render();
        focusScanner();
      });
    });
    app()?.$('stockClearButton')?.addEventListener('click', () => {
      state.lines.clear();
      render();
      setStatus('Liste vidée.');
      focusScanner();
    });
    app()?.$('stockValidateButton')?.addEventListener('click', validate);
    app()?.$('stockCreateButton')?.addEventListener('click', createProduct);
  };

  const validate = async () => {
    const lines = Array.from(state.lines.values());
    if (!lines.length) return setStatus('Scanne au moins un produit.', true);
    if (lines.some((line) => line.quantity > Number(line.product.quantity || 0))) {
      return setStatus('Impossible de valider : une quantité dépasse le stock disponible.', true);
    }

    const button = app().$('stockValidateButton');
    if (button) button.disabled = true;
    setStatus('Enregistrement de la sortie…');
    const note = app().$('stockExitNote')?.value || null;
    const { error } = await app().db.rpc('register_garage_stock_exit', {
      p_lines: lines.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      p_note: note
    });
    if (error) {
      setStatus(error.message || 'Sortie non enregistrée.', true);
      if (button) button.disabled = false;
      return;
    }

    state.lines.clear();
    await load();
    setStatus('Sortie enregistrée. Les quantités du stock ont été décrémentées.');
    focusScanner();
  };

  const createProduct = async () => {
    const barcode = String(app().$('stockNewBarcode')?.value || '').trim();
    const reference = String(app().$('stockNewReference')?.value || '').trim() || null;
    const name = String(app().$('stockNewName')?.value || '').trim();
    const unit = String(app().$('stockNewUnit')?.value || '').trim() || 'unité';
    const quantity = Number(app().$('stockNewQuantity')?.value || 0);

    if (!barcode || !name || !Number.isFinite(quantity) || quantity < 0) {
      return setStatus('Code-barres, nom et stock initial sont obligatoires.', true);
    }

    const button = app().$('stockCreateButton');
    if (button) button.disabled = true;
    const { error } = await app().db.from('garage_stock_products').insert({
      barcode, reference, name, unit, quantity
    });
    if (error) {
      setStatus(error.message || 'Impossible de créer le produit.', true);
      if (button) button.disabled = false;
      return;
    }

    await load();
    setStatus(`Produit « ${name} » ajouté au catalogue.`);
    focusScanner();
  };

  const load = async () => {
    const root = host();
    if (!root) return;
    root.innerHTML = '<div class="card"><p class="muted">Chargement du catalogue…</p></div>';
    const { data, error } = await app().db
      .from('garage_stock_products')
      .select('id,barcode,reference,name,unit,quantity,active')
      .eq('active', true)
      .order('name', { ascending: true });
    if (error) throw error;
    state.products = Array.isArray(data) ? data : [];
    render();
    focusScanner();
  };

  window.EDMAdminStock = { load };
})();
