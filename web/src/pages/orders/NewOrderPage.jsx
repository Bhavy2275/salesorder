import React, { useEffect, useRef, useState } from 'react';
import { productsApi, toProductForm } from '../../api/products.api';
import { clientsApi } from '../../api/clients.api';
import { ordersApi } from '../../api/orders.api';
import { Search, Plus, Minus, ShoppingCart, Trash2, CheckCircle, X, Download, Printer } from 'lucide-react';
import { downloadReceiptPdf, printReceipt } from '../../utils/receipt';

const fmt = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);

const orderDraftKey = (userId) => `sales-order-draft:${userId || 'default'}`;
const readOrderDraft = (userId) => {
  try {
    const raw = window.localStorage.getItem(orderDraftKey(userId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

function SuccessModal({ order, onClose, onSaveDeal }) {
  const [editingDeal, setEditingDeal] = useState(false);
  const [finalAmount, setFinalAmount] = useState(String(order.grand_total));
  const [savingDeal, setSavingDeal] = useState(false);
  const [dealError, setDealError] = useState('');
  const amount = Number(finalAmount);
  const amountValid = finalAmount.trim() !== '' && Number.isFinite(amount) && amount >= 0
    && amount <= Number(order.subtotal) + Number(order.total_gst);

  const saveDeal = async () => {
    setSavingDeal(true);
    setDealError('');
    try {
      await onSaveDeal(amount);
      setEditingDeal(false);
    } catch (error) {
      setDealError(error.response?.data?.error || 'Could not update this deal.');
    } finally {
      setSavingDeal(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm text-center p-8">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle size={32} className="text-green-600" />
        </div>
        <h3 className="text-xl font-black text-gray-900 mb-1">Order Placed!</h3>
        <p className="text-gray-500 text-sm mb-4">
          Order <span className="font-bold text-gray-800">#{order.order_number}</span> has been submitted. You can still modify the deal before picking starts.
        </p>
        <div className="bg-gray-50 rounded-xl p-4 mb-6 text-left space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Items</span>
            <span className="font-semibold">{order.items.length}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Total</span>
            <span className="font-bold text-violet-700">{fmt(editingDeal && amountValid ? amount : order.grand_total)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Payment</span>
            <span className="font-semibold capitalize">{order.payment_terms.replace('_', ' ')}</span>
          </div>
        </div>
        {editingDeal && (
          <div className="mb-4 rounded-xl border border-violet-100 bg-violet-50 p-4 text-left">
            <label className="block text-xs font-bold text-gray-600 mb-1" htmlFor="deal-final-amount">Final bill amount</label>
            <input
              id="deal-final-amount"
              type="number"
              min="0"
              max={Number(order.subtotal) + Number(order.total_gst)}
              step="0.01"
              inputMode="decimal"
              value={finalAmount}
              onChange={(event) => setFinalAmount(event.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <p className="mt-1 text-xs text-gray-500">The same order number is kept. Editing is available until warehouse picking begins.</p>
            {dealError && <p role="alert" className="mt-2 text-xs text-red-600">{dealError}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <button onClick={() => printReceipt(order)}
            className="flex items-center justify-center gap-2 bg-violet-600 hover:bg-violet-700 text-white font-bold py-3 rounded-xl transition">
            <Printer size={16} /> Print Receipt
          </button>
          <button onClick={() => downloadReceiptPdf(order)}
            className="flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold py-3 rounded-xl transition">
            <Download size={16} /> Download PDF
          </button>
        </div>
        {editingDeal ? (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setEditingDeal(false); setFinalAmount(String(order.grand_total)); setDealError(''); }} disabled={savingDeal}
              className="w-full border border-gray-200 text-gray-600 font-bold py-3 rounded-xl transition disabled:opacity-50">
              Back to order
            </button>
            <button onClick={saveDeal} disabled={!amountValid || savingDeal}
              className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold py-3 rounded-xl transition">
              {savingDeal ? 'Saving…' : 'Save deal'}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {order.status === 'placed' && <button onClick={() => setEditingDeal(true)}
              className="w-full border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold py-3 rounded-xl transition">
              Modify this deal
            </button>}
            <button onClick={onClose}
              className="w-full bg-violet-600 hover:bg-violet-700 text-white font-bold py-3 rounded-xl transition">
              Place Another Order
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function NewOrderPage({ user }) {
  const [initialDraft] = useState(() => readOrderDraft(user?.id));
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [search, setSearch] = useState(initialDraft.search || '');
  const [cart, setCart] = useState(initialDraft.cart || {}); // { productId: quantity }
  const [freeQuantities, setFreeQuantities] = useState(initialDraft.freeQuantities || {});
  const [finalAmount, setFinalAmount] = useState(initialDraft.finalAmount ?? '');
  const finalAmountEdited = useRef(Boolean(initialDraft.finalAmountEdited));
  const [client, setClient] = useState(initialDraft.client || '');
  const [mobile, setMobile] = useState(initialDraft.mobile || '');
  const [alternateMobile, setAlternateMobile] = useState(initialDraft.alternateMobile || '');
  const [address, setAddress] = useState(initialDraft.address || '');
  const [gstin, setGstin] = useState(initialDraft.gstin || '');
  const [notes, setNotes] = useState(initialDraft.notes || '');
  const [payment, setPayment] = useState(initialDraft.payment || 'cash');
  const [success, setSuccess] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [customerErrors, setCustomerErrors] = useState({});

  useEffect(() => {
    let cancelled = false;
    productsApi.list()
      .then((rows) => {
        if (!cancelled) setProducts(rows.map(toProductForm));
      })
      .catch((err) => {
        if (!cancelled) setProductsError(err.response?.data?.error || 'Could not load products. Please retry.');
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(orderDraftKey(user?.id), JSON.stringify({
        search, cart, freeQuantities, finalAmount, finalAmountEdited: finalAmountEdited.current,
        client, mobile, alternateMobile, address, gstin, notes, payment,
      }));
    } catch {
      // Keep the order form usable if browser storage is unavailable or full.
    }
  }, [user?.id, search, cart, freeQuantities, finalAmount, client, mobile, alternateMobile, address, gstin, notes, payment]);

  const filtered = products.filter(
    (p) =>
      p.availableStock > 0 &&
      (p.name.toLowerCase().includes(search.toLowerCase()) ||
       (p.sku || '').toLowerCase().includes(search.toLowerCase()) ||
       (p.category || '').toLowerCase().includes(search.toLowerCase()))
  );

  const addToCart  = (id) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
  const removeFromCart = (id) => {
    const paidQty = cart[id] || 0;
    const freeQty = freeQuantities[id] || 0;
    if (paidQty <= 1 && freeQty > 0) {
      setCart((current) => ({ ...current, [id]: 0 }));
      return;
    }
    if (paidQty <= 1) setFreeQuantities((current) => ({ ...current, [id]: 0 }));
    setCart((c) => {
      const next = { ...c };
      if (next[id] > 1) next[id]--;
      else delete next[id];
      return next;
    });
  };
  const removeAll = (id) => {
    setCart((c) => { const n = { ...c }; delete n[id]; return n; });
    setFreeQuantities((c) => { const n = { ...c }; delete n[id]; return n; });
  };

  const cartItems = [...new Set([...Object.keys(cart), ...Object.keys(freeQuantities)])]
    .filter((id) => (cart[id] || 0) + (freeQuantities[id] || 0) > 0 && products.some((product) => product.id === id))
    .map((id) => {
    const qty = cart[id] || 0;
    const p = products.find((x) => x.id === id);
    return { ...p, quantity: qty, freeQty: freeQuantities[id] || 0, productId: id, total: p.price * qty };
  });
  const cartTotal = cartItems.reduce((s, it) => s + it.total, 0);
  const cartGST   = cartItems.reduce((s, it) => s + (it.total * it.gst) / 100, 0);
  const calculatedTotal = Math.round((cartTotal + cartGST) * 100) / 100;

  useEffect(() => {
    if (!productsLoading && !finalAmountEdited.current) setFinalAmount(String(calculatedTotal));
  }, [calculatedTotal, productsLoading]);

  const updateFreeQuantity = (productId, quantity) => {
    const product = products.find((item) => item.id === productId);
    const paidQuantity = cart[productId] || 0;
    const maxFree = Math.max(0, (product?.availableStock || 0) - paidQuantity);
    const nextQuantity = Math.min(maxFree, Math.max(0, Math.floor(Number(quantity) || 0)));
    setFreeQuantities((current) => {
      const next = { ...current };
      if (nextQuantity === 0) delete next[productId];
      else next[productId] = nextQuantity;
      return next;
    });
  };

  const removeFreeUnit = (productId) => {
    setFreeQuantities((current) => {
      const currentQuantity = Number(current[productId]) || 0;
      if (currentQuantity <= 1) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      return { ...current, [productId]: currentQuantity - 1 };
    });
  };

  const placeOrder = async () => {
    const digits = mobile.replace(/\D/g, '');
    const errors = {
      client: client.trim() ? '' : 'Enter the party or shop name.',
      mobile: digits.length === 10 ? '' : 'Enter a valid 10-digit customer mobile number.',
    };
    setCustomerErrors(errors);
    if (errors.client || errors.mobile) return;
    if (cartItems.length === 0) { alert('Add at least one product to cart.'); return; }
    const selectedFinalAmount = Number(finalAmount);
    if (!finalAmount.trim() || !Number.isFinite(selectedFinalAmount) || selectedFinalAmount < 0 || selectedFinalAmount > calculatedTotal) {
      setOrderError('Enter a final bill amount between ₹0 and the calculated total.');
      return;
    }
    setSubmitting(true);
    setOrderError('');
    try {
      const clientRecord = await clientsApi.createOrGet({
        businessName: client.trim(),
        contactPerson: client.trim(),
        mobilePrimary: mobile.replace(/\D/g, ''),
        mobileSecondary: alternateMobile.replace(/\D/g, '') || null,
        gstNumber: gstin.trim() || null,
        address: address.trim(),
        paymentTerms: payment,
      });
      const created = await ordersApi.create({
        clientId: clientRecord.id,
        items: cartItems.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
          freeQty: item.freeQty,
          schemeName: item.freeQty > 0 ? 'Salesperson deal' : undefined,
          unitPrice: item.price,
          gstPercent: item.gst,
        })),
        finalAmount: selectedFinalAmount,
        paymentTerms: payment,
        notes: notes.trim() || undefined,
      });
      const cloudOrder = await ordersApi.detail(created.id);
      try { window.localStorage.removeItem(orderDraftKey(user?.id)); } catch { /* Storage can be unavailable. */ }
      setSuccess({
        ...cloudOrder,
        salesperson: cloudOrder.salesperson?.name ? cloudOrder.salesperson : { id: user.id, name: user.name },
      });
      setCart({});
      setFreeQuantities({});
      setFinalAmount('');
      finalAmountEdited.current = false;
      setClient(''); setMobile(''); setAlternateMobile(''); setAddress(''); setGstin(''); setNotes('');
    } catch (error) {
      setOrderError(error.response?.data?.error || 'Could not save the order to Supabase. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const saveFinalAmount = async (finalAmount) => {
    await ordersApi.updateFinalAmount(success.id, finalAmount);
    const updatedOrder = await ordersApi.detail(success.id);
    setSuccess((current) => ({ ...current, ...updatedOrder, salesperson: current.salesperson }));
  };

  if (success) {
    return <SuccessModal order={success} onClose={() => setSuccess(null)} onSaveDeal={saveFinalAmount} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-screen-xl mx-auto px-4 py-5 sm:px-6 sm:py-6">
        {orderError && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{orderError}</div>}
        <div className="mb-6">
          <h1 className="text-2xl font-black text-gray-900">Place New Order</h1>
          <p className="text-sm text-gray-400 mt-1">Hi {user.name} — select products and submit order</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── Product Catalogue ── */}
          <div className="lg:col-span-2 space-y-4">
            {/* Client */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-sm font-bold text-gray-800 mb-3">Customer Details</h2>
              <p className="text-xs text-gray-400 -mt-2 mb-3">Enter the required shop name and mobile number to confirm this order.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-gray-600">Party / Shop Name *
                  <input value={client} aria-invalid={Boolean(customerErrors.client)} onChange={(e) => { setClient(e.target.value); setCustomerErrors((current) => ({ ...current, client: '' })); }} placeholder="e.g. Sharma General Store" className={`mt-1 w-full px-3 py-2.5 border rounded-xl text-sm font-normal bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500 ${customerErrors.client ? 'border-red-300' : 'border-gray-200'}`} />
                  {customerErrors.client && <span role="alert" className="mt-1 block text-xs text-red-600">{customerErrors.client}</span>}
                </label>
                <label className="text-xs font-semibold text-gray-600">Mobile No. *
                  <input type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} value={mobile} aria-invalid={Boolean(customerErrors.mobile)} onChange={(e) => { setMobile(e.target.value.replace(/\D/g, '').slice(0, 10)); setCustomerErrors((current) => ({ ...current, mobile: '' })); }} placeholder="10-digit customer mobile" className={`mt-1 w-full px-3 py-2.5 border rounded-xl text-sm font-normal bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500 ${customerErrors.mobile ? 'border-red-300' : 'border-gray-200'}`} />
                  {customerErrors.mobile && <span role="alert" className="mt-1 block text-xs text-red-600">{customerErrors.mobile}</span>}
                </label>
                <label className="text-xs font-semibold text-gray-600">Alternate Mobile (optional)<input type="tel" inputMode="numeric" maxLength={10} value={alternateMobile} onChange={(e) => setAlternateMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit alternate mobile" className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-normal bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500" /></label>
                <label className="text-xs font-semibold text-gray-600">GST No. (optional)<input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="GSTIN" className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-normal bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500" /></label>
                <label className="sm:col-span-2 text-xs font-semibold text-gray-600">Address<input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Delivery / billing address" className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-normal bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500" /></label>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products…"
                className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Product grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {productsLoading && <div className="col-span-2 text-center py-12 text-gray-400 bg-white rounded-2xl border border-gray-100">Loading products...</div>}
              {!productsLoading && productsError && <div role="alert" className="col-span-2 text-center py-12 text-red-600 bg-white rounded-2xl border border-red-100">{productsError}</div>}
              {!productsLoading && !productsError && filtered.map((p) => {
                const inCart = cart[p.id] || 0;
                const freeInCart = freeQuantities[p.id] || 0;
                return (
                  <div key={p.id}
                    className={`bg-white rounded-2xl border shadow-sm p-4 transition ${inCart > 0 ? 'border-violet-300 ring-1 ring-violet-200' : 'border-gray-100'}`}>
                    <div className="flex items-start gap-3">
                      <span className="text-3xl">{p.image}</span>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-gray-800 text-sm leading-tight">{p.name}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{p.sku} · {p.category}</p>
                        <div className="flex items-center justify-between mt-2">
                          <div>
                            <span className="font-black text-gray-900">{fmt(p.price)}</span>
                            <span className="text-xs text-gray-400 line-through ml-1">{fmt(p.mrp)}</span>
                          </div>
                          <span className="text-xs text-gray-400">{p.availableStock} available</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-lg">+{p.gst}% GST</span>
                      {inCart === 0 ? (
                        <div className="flex items-center gap-2">
                          <button onClick={() => addToCart(p.id)}
                            disabled={freeInCart >= p.availableStock}
                            className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white text-xs font-bold px-3 py-2 rounded-xl transition">
                            <Plus size={12} /> Add
                          </button>
                          <button onClick={() => updateFreeQuantity(p.id, freeInCart + 1)} disabled={freeInCart >= p.availableStock}
                            className="flex items-center gap-1 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 text-xs font-bold px-3 py-2 rounded-xl transition">
                            + Free
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button onClick={() => removeFromCart(p.id)}
                            className="w-7 h-7 bg-gray-100 hover:bg-gray-200 rounded-lg flex items-center justify-center transition">
                            <Minus size={13} />
                          </button>
                          <span className="w-6 text-center font-black text-gray-900 text-sm">{inCart}</span>
                          <button onClick={() => inCart + freeInCart < p.availableStock && addToCart(p.id)}
                            disabled={inCart + freeInCart >= p.availableStock}
                            className="w-7 h-7 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 rounded-lg flex items-center justify-center text-white transition">
                            <Plus size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {!productsLoading && !productsError && filtered.length === 0 && (
                <div className="col-span-2 text-center py-16 text-gray-400 bg-white rounded-2xl border border-gray-100">
                  No products found
                </div>
              )}
            </div>
          </div>

          {/* ── Cart ── */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm sticky top-20">
              <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
                <ShoppingCart size={16} className="text-violet-600" />
                <h2 className="font-bold text-gray-900">Order Cart</h2>
                <span className="ml-auto bg-violet-100 text-violet-700 text-xs font-bold px-2 py-0.5 rounded-full">
                  {cartItems.length} items
                </span>
              </div>

              {cartItems.length === 0 ? (
                <div className="px-5 py-10 text-center text-gray-400 text-sm">
                  <ShoppingCart size={28} className="mx-auto mb-2 opacity-30" />
                  No items added yet
                </div>
              ) : (
                <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
                  {cartItems.map((it) => (
                    <div key={it.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="text-xl">{it.image}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-800 truncate">{it.name}</p>
                        <p className="text-xs text-gray-400">{it.quantity > 0 ? `${it.quantity} × ${fmt(it.price)}` : 'Free item'}</p>
                        {it.freeQty > 0 && <p className="text-xs font-semibold text-emerald-700">+ {it.freeQty} free</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-gray-900">{fmt(it.total)}</p>
                        <button type="button" onClick={() => removeAll(it.id)} className="text-gray-300 hover:text-red-400 transition" aria-label={`Remove ${it.name} from order`}>
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {cartItems.length > 0 && (
                <div className="divide-y divide-gray-50 border-t border-gray-100">
                  {cartItems.map((item) => {
                    const maxFree = Math.max(0, item.availableStock - item.quantity);
                    return (
                      <div key={`free-${item.id}`} className="flex items-center justify-between px-5 py-2.5">
                        <span className="text-xs font-semibold text-emerald-700">Free units · {item.name}</span>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => removeFreeUnit(item.id)} disabled={!item.freeQty}
                            className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 disabled:opacity-40" aria-label={`Remove free ${item.name}`}>−</button>
                          <span className="w-4 text-center text-sm font-bold">{item.freeQty}</span>
                          <button type="button" onClick={() => updateFreeQuantity(item.id, item.freeQty + 1)} disabled={item.freeQty >= maxFree}
                            className="w-7 h-7 rounded-lg bg-emerald-600 text-white disabled:opacity-40" aria-label={`Add free ${item.name}`}>+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="px-5 py-4 border-t border-gray-100 space-y-3">
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-gray-500"><span>Subtotal</span><span>{fmt(cartTotal)}</span></div>
                  <div className="flex justify-between text-gray-500"><span>GST</span><span>{fmt(cartGST)}</span></div>
                  <label className="block pt-2 text-xs font-semibold text-gray-600">Final bill amount
                    <input type="number" min="0" max={calculatedTotal} step="0.01" inputMode="decimal" value={finalAmount}
                      onChange={(event) => { finalAmountEdited.current = true; setFinalAmount(event.target.value); }}
                      className="mt-1 w-full px-3 py-2 border border-violet-200 rounded-xl text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-violet-500" />
                  </label>
                  <p className="text-xs text-gray-400">Set to ₹0 for a fully complimentary bill. Free units are listed separately.</p>
                  <div className="flex justify-between font-black text-gray-900 text-base pt-1 border-t border-gray-100">
                    <span>Total</span><span className="text-violet-700">{fmt(Number(finalAmount) || 0)}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Payment Terms</label>
                  <select value={payment} onChange={(e) => setPayment(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500">
                    <option value="cash">Cash</option>
                    <option value="online">Online</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Notes (optional)</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)}
                    rows={2} placeholder="Delivery instructions…"
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
                </div>

                <button
                  onClick={placeOrder}
                  disabled={cartItems.length === 0 || submitting || !finalAmount.trim() || !Number.isFinite(Number(finalAmount)) || Number(finalAmount) < 0 || Number(finalAmount) > calculatedTotal}
                  className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-40 text-white font-bold py-3 rounded-xl transition flex items-center justify-center gap-2">
                  <CheckCircle size={16} /> {submitting ? 'Saving to cloud…' : 'Confirm Order'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
