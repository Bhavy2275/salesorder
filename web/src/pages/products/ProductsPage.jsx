import React, { useState, useCallback, useEffect } from 'react';
import { productsApi, toProductForm, toProductPayload } from '../../api/products.api';
import {
  Plus, Pencil, Trash2, Package, Search, X, Check, AlertTriangle
} from 'lucide-react';

const CATEGORIES = ['Confectionery', 'Biscuits', 'Instant Food', 'Dairy', 'Staples', 'Household', 'Beverages', 'Personal Care', 'Other'];
const EMOJIS     = ['📦','🍫','🍪','🍜','🧈','🧂','🧼','🥤','🧴','🫙','🛒','🍱'];

function ProductForm({ initial = {}, onSave, onCancel, saving = false }) {
  const [f, setF] = useState({
    name: '', sku: '', category: 'Staples', mrp: '', price: '', gst: '5', stock: '', unit: 'piece', image: '📦', hsn: '', logoUrl: '',
    ...initial,
  });
  const [validationError, setValidationError] = useState('');
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const setMoney = (k) => (e) => {
    const value = e.target.value;
    if (/^\d*\.?\d{0,2}$/.test(value)) setF((p) => ({ ...p, [k]: value }));
  };

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="font-bold text-gray-900">{initial.id ? 'Edit Product' : 'Add New Product'}</h3>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        {validationError && <div role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-6">{validationError}</div>}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain">
          {/* Emoji picker */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Icon</label>
            <div className="flex flex-wrap gap-2">
              {EMOJIS.map((em) => (
                <button key={em} type="button" onClick={() => setF((p) => ({ ...p, image: em }))}
                  className={`text-xl w-10 h-10 rounded-xl border-2 transition ${f.image === em ? 'border-violet-500 bg-violet-50' : 'border-gray-100 bg-gray-50 hover:bg-gray-100'}`}>
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Product Name *</label>
              <input value={f.name} onChange={set('name')} placeholder="e.g. Amul Butter 500g"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">HSN Code</label>
              <input value={f.hsn || ''} onChange={set('hsn')} placeholder="e.g. 1905" className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Product Logo URL (optional)</label>
              <input value={f.logoUrl || ''} onChange={set('logoUrl')} placeholder="https://…" className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">SKU Code *</label>
              <input value={f.sku} onChange={set('sku')} placeholder="e.g. AML-B500"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Category</label>
              <select value={f.category} onChange={set('category')}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50">
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">MRP (₹) *</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" value={f.mrp} onChange={setMoney('mrp')} placeholder="0.00"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Selling Price (₹) *</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" value={f.price} onChange={setMoney('price')} placeholder="0.00"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">GST %</label>
              <select value={f.gst} onChange={set('gst')}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50">
                {[0,5,12,18,28].map((g) => <option key={g} value={g}>{g}%</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Opening Stock *</label>
              <input type="number" value={f.stock} onChange={set('stock')} placeholder="0"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Unit</label>
              <select value={f.unit} onChange={set('unit')}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-gray-50">
                {['piece','packet','box','kg','litre','pack','dozen','carton'].map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>
        </div>
        <div className="flex gap-3 px-4 pb-4 sm:px-6 sm:pb-6 pt-2">
          <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition">Cancel</button>
          <button
            disabled={saving}
            onClick={() => {
              if (!f.name.trim() || !f.sku.trim() || f.mrp === '' || f.price === '' || f.stock === '') {
                setValidationError('Enter product name, SKU, MRP, selling price, and opening stock.');
                return;
              }
              if (Number(f.mrp) < 0 || Number(f.price) < 0 || Number(f.stock) < 0 || Number(f.price) > Number(f.mrp)) {
                setValidationError('Enter valid non-negative amounts, and keep selling price at or below MRP.');
                return;
              }
              setValidationError('');
              onSave(f);
            }}
            className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Check size={15} /> {saving ? 'Saving…' : initial.id ? 'Save Changes' : 'Add Product'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch]     = useState('');
  const [modal, setModal]       = useState(null); // null | 'add' | product-obj
  const [deleted, setDeleted]   = useState(null);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rows, categoryRows] = await Promise.all([productsApi.list(), productsApi.categories()]);
      setCategories(categoryRows);
      setProducts(rows.map(toProductForm));
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load products from the database. Please sign in again or retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.sku.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = async (data) => {
    if (Number(data.price) > Number(data.mrp)) {
      setError('Selling price cannot exceed MRP.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = toProductPayload(data, categories);
      if (data.id) await productsApi.update(data.id, payload);
      else await productsApi.create(payload);
      setModal(null);
      await refresh();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save the product. Check the fields and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setError('');
    try {
      await productsApi.remove(id);
      setDeleted(id);
      await refresh();
      setTimeout(() => setDeleted(null), 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not delete the product.');
    }
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);

  return (
    <div className="min-h-screen bg-gray-50">
      {modal && (
        <ProductForm
          initial={modal === 'add' ? {} : modal}
          onSave={handleSave}
          saving={saving}
          onCancel={() => setModal(null)}
        />
      )}

      <div className="max-w-screen-xl mx-auto px-4 py-5 sm:px-6 sm:py-6">
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {/* Header */}
        <div className="flex flex-col items-start gap-4 mb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-black text-gray-900">Product Inventory</h1>
            <p className="text-sm text-gray-400 mt-1">{products.length} products · Manage stock and pricing</p>
          </div>
          <button onClick={() => setModal('add')}
            className="flex w-full items-center justify-center gap-2 bg-violet-600 hover:bg-violet-700 text-white font-bold px-5 py-2.5 rounded-xl transition shadow-sm sm:w-auto">
            <Plus size={16} /> Add Product
          </button>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6">
          {[
            { label: 'Total SKUs',    value: products.length,                                color: 'bg-violet-50 text-violet-700' },
            { label: 'Low Stock (<20)', value: products.filter((p) => p.availableStock < 20).length,  color: 'bg-amber-50 text-amber-700' },
            { label: 'Out of Stock',  value: products.filter((p) => p.availableStock === 0).length,   color: 'bg-red-50 text-red-700' },
          ].map((s) => (
            <div key={s.label} className={`rounded-2xl p-3 sm:p-4 ${s.color} border border-white`}>
              <p className="text-2xl sm:text-3xl font-black">{s.value}</p>
              <p className="text-[11px] sm:text-sm font-semibold mt-1 opacity-80">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, or category…"
            className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        {/* Table */}
        <div className="sm:hidden space-y-3">
          {loading && <div className="bg-white rounded-2xl p-8 text-center text-gray-400">Loading products…</div>}
          {!loading && filtered.length === 0 && <div className="bg-white rounded-2xl p-8 text-center text-gray-400">No products found</div>}
          {filtered.map((p) => (
            <article key={p.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-start gap-3">
                {p.logoUrl ? <img src={p.logoUrl} alt="" className="w-10 h-10 rounded-lg object-contain" /> : <span className="text-3xl">{p.image}</span>}
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold text-gray-900 break-words">{p.name}</h2>
                  <p className="text-xs text-gray-500 font-mono mt-1">{p.sku}</p>
                </div>
                <span className={`shrink-0 font-bold ${p.availableStock === 0 ? 'text-red-600' : p.availableStock < 20 ? 'text-amber-600' : 'text-green-600'}`}>{p.availableStock} <span className="text-xs font-normal text-gray-400">available {p.unit}</span><span className="block text-right text-[10px] font-normal text-gray-400">{p.stock} physical · {p.reservedStock} reserved</span></span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-sm">
                <span className="bg-violet-50 text-violet-700 text-xs font-semibold px-2.5 py-1 rounded-full">{p.category}</span>
                <span className="font-bold text-gray-900">{fmt(p.price)}</span>
                <span className="text-gray-400 line-through text-xs">{fmt(p.mrp)}</span>
                <span className="text-gray-500 text-xs">GST {p.gst}%</span>
                {p.hsn && <span className="text-gray-500 text-xs">HSN {p.hsn}</span>}
              </div>
              <div className="flex justify-end gap-1 mt-2 border-t border-gray-100 pt-2">
                <button onClick={() => setModal(p)} aria-label={`Edit ${p.name}`} className="p-2 text-gray-400 hover:text-violet-600 rounded-lg"><Pencil size={16} /></button>
                <button onClick={() => handleDelete(p.id)} aria-label={`Delete ${p.name}`} className="p-2 text-gray-400 hover:text-red-500 rounded-lg"><Trash2 size={16} /></button>
              </div>
            </article>
          ))}
        </div>

        <div className="hidden sm:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Product</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">SKU</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Category</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">MRP</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Price</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">HSN</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">GST</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Available / Physical</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={9} className="text-center py-16 text-gray-400">
                  <Package size={32} className="mx-auto mb-2 opacity-30" />
                  <p>No products found</p>
                </td></tr>
              )}
              {loading && <tr><td colSpan={9} className="text-center py-16 text-gray-400">Loading products…</td></tr>}
              {filtered.map((p) => (
                <tr key={p.id}
                  className={`border-b border-gray-50 hover:bg-gray-50 transition ${deleted === p.id ? 'opacity-0' : ''}`}
                  style={{ transition: 'opacity 0.3s' }}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {p.logoUrl ? <img src={p.logoUrl} alt="" className="w-8 h-8 rounded-lg object-contain" /> : <span className="text-2xl">{p.image}</span>}
                      <span className="font-semibold text-gray-800">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.sku}</td>
                  <td className="px-4 py-3">
                    <span className="bg-violet-50 text-violet-700 text-xs font-semibold px-2.5 py-1 rounded-full">{p.category}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-gray-500 line-through">{fmt(p.mrp)}</td>
                  <td className="px-4 py-3 text-right font-bold text-gray-900">{fmt(p.price)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-gray-500">{p.hsn || '—'}</td>
                  <td className="px-4 py-3 text-right text-gray-500">{p.gst}%</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`font-bold text-base ${p.availableStock === 0 ? 'text-red-600' : p.availableStock < 20 ? 'text-amber-600' : 'text-green-600'}`}>
                      {p.availableStock}
                    </span>
                    {p.availableStock < 20 && p.availableStock > 0 && <AlertTriangle size={11} className="inline ml-1 text-amber-500" />}
                    <span className="text-xs text-gray-400 ml-1">available {p.unit}</span>
                    <span className="block text-[10px] text-gray-400">{p.stock} physical · {p.reservedStock} reserved</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <button onClick={() => setModal(p)}
                        className="p-2 text-gray-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => handleDelete(p.id)}
                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </div>
  );
}
