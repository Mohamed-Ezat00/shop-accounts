import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createBlankState, loadLocalState, saveLocalState } from './services/offlineStorage';
import { syncWithServer } from './services/syncService';
import type { EntryType, ShopDbState, ShopEntry } from './types';
import { calculateTotals, ENTRY_LABELS, fmtCurrency, todayStr } from './utils/calculations';

type TabKey = 'home' | 'add' | 'history' | 'settings';

export function App() {
  const [db, setDb] = useState<ShopDbState>(() => createBlankState());
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add-entry form state
  const [type, setType] = useState<EntryType>('purchase');
  const [date, setDate] = useState<string>(() => todayStr());
  const [amount, setAmount] = useState<string>('');
  const [paid, setPaid] = useState<string>('0');
  const [cost, setCost] = useState<string>('');
  const [saleCash, setSaleCash] = useState<string>('');
  const [checkNo, setCheckNo] = useState<string>('');
  const [supplier, setSupplier] = useState<string>('');
  const [memo, setMemo] = useState<string>('');
  const [reduceDebt, setReduceDebt] = useState<boolean>(true);

  // Opening balance form state
  const [openCash, setOpenCash] = useState<string>('0');
  const [openStock, setOpenStock] = useState<string>('0');
  const [openDebt, setOpenDebt] = useState<string>('0');
  const [openRecv, setOpenRecv] = useState<string>('0');
  const [openIssued, setOpenIssued] = useState<string>('0');

  const dbRef = useRef<ShopDbState>(db);
  dbRef.current = db;
  const syncingRef = useRef(false);

  const fillOpeningForm = useCallback((state: ShopDbState) => {
    setOpenCash(String(state.opening.cash || 0));
    setOpenStock(String(state.opening.stock || 0));
    setOpenDebt(String(state.opening.debt || 0));
    setOpenRecv(String(state.opening.recv || 0));
    setOpenIssued(String(state.opening.issued || 0));
  }, []);

  const triggerSync = useCallback(async (targetState?: ShopDbState) => {
    if (!navigator.onLine || syncingRef.current) return;
    syncingRef.current = true;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const merged = await syncWithServer(targetState ?? dbRef.current);
      setDb(merged);
      await saveLocalState(merged);
      fillOpeningForm(merged);
    } catch {
      setSyncError('تعذر الاتصال بالسيرفر، البيانات محفوظة محليًا وسيتم رفعها تلقائيًا');
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [fillOpeningForm]);

  // Initial load from IndexedDB + initial sync if online
  useEffect(() => {
    let active = true;
    loadLocalState().then((initial) => {
      if (!active) return;
      setDb(initial);
      fillOpeningForm(initial);
      setLoaded(true);
      if (navigator.onLine) {
        triggerSync(initial);
      }
    });
    return () => {
      active = false;
    };
  }, [fillOpeningForm, triggerSync]);

  // Listen to browser online/offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      triggerSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync]);

  const activeEntries = useMemo(
    () => db.entries.filter((e) => !e.isDeleted),
    [db.entries]
  );

  const pendingCount = useMemo(() => {
    const entryPending = db.entries.filter((e) => e.syncStatus === 'pending').length;
    return entryPending + (db.pendingOpening ? 1 : 0) + (db.pendingReset ? 1 : 0);
  }, [db]);

  const totals = useMemo(
    () => calculateTotals(db.opening, activeEntries),
    [db.opening, activeEntries]
  );

  const todaySummary = useMemo(() => {
    const d = todayStr();
    const day = activeEntries.filter((e) => e.date === d);
    const sum = (t: EntryType) =>
      day.filter((e) => e.type === t).reduce((s, e) => s + e.amount, 0);
    return {
      sales: sum('sale'),
      purchases: sum('purchase'),
      profit: day
        .filter((e) => e.type === 'sale')
        .reduce((s, e) => s + e.amount - (e.cost || 0), 0),
      collected: sum('collect'),
    };
  }, [activeEntries]);

  const persistAndMaybeSync = async (nextState: ShopDbState) => {
    setDb(nextState);
    await saveLocalState(nextState);
    if (navigator.onLine) {
      await triggerSync(nextState);
    }
  };

  const toNum = (v: string) => Math.max(0, Number(v) || 0);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const amt = toNum(amount);
    const paidVal = toNum(paid);
    const costVal = toNum(cost);
    const saleCashVal = saleCash.trim() === '' ? amt : toNum(saleCash);

    if (!date) {
      setFeedback({ type: 'err', text: 'اختر التاريخ' });
      return;
    }
    if (type === 'purchase' && paidVal > amt) {
      setFeedback({ type: 'err', text: 'المدفوع لا يمكن أن يكون أكبر من قيمة الفاتورة' });
      return;
    }
    if (type === 'sale') {
      if (costVal > amt) {
        setFeedback({ type: 'err', text: 'تكلفة البضاعة لا يمكن أن تكون أكبر من سعر البيع' });
        return;
      }
      if (saleCashVal > amt) {
        setFeedback({ type: 'err', text: 'النقدية المستلمة لا يمكن أن تتجاوز قيمة البيع' });
        return;
      }
    }
    if (type === 'supplierPay' && amt > totals.debt) {
      setFeedback({ type: 'err', text: 'المبلغ أكبر من مديونية التجار المسجلة' });
      return;
    }
    if (type === 'collect' && amt > totals.recv) {
      setFeedback({ type: 'err', text: 'المبلغ أكبر من الشيكات الواردة غير المحصلة' });
      return;
    }
    if (type === 'clearIssued' && amt > totals.issued) {
      setFeedback({ type: 'err', text: 'المبلغ أكبر من الشيكات الصادرة غير المصروفة' });
      return;
    }

    const now = new Date().toISOString();
    const newEntry: ShopEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      date,
      amount: amt,
      paid: type === 'purchase' ? paidVal : 0,
      cost: type === 'sale' ? costVal : 0,
      saleCash: type === 'sale' ? saleCashVal : null,
      reduceDebt: type === 'issued' ? reduceDebt : false,
      memo: memo.trim(),
      supplier: supplier.trim(),
      checkNo: checkNo.trim(),
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending',
    };

    const nextState: ShopDbState = {
      ...db,
      entries: [...db.entries, newEntry],
    };

    await persistAndMaybeSync(nextState);

    setAmount('');
    setPaid('0');
    setCost('');
    setSaleCash('');
    setCheckNo('');
    setSupplier('');
    setMemo('');
    setDate(todayStr());
    setFeedback({
      type: 'ok',
      text: navigator.onLine
        ? 'تم حفظ العملية وتحديث الإجماليات'
        : 'تم حفظ العملية أوفلاين، وستُرفع تلقائيًا عند توفر الإنترنت',
    });
  };

  const handleDeleteEntry = async (id: string) => {
    if (!window.confirm('متأكد من حذف العملية؟')) return;
    const now = new Date().toISOString();
    const nextEntries = db.entries.map((entry) =>
      entry.id === id
        ? { ...entry, isDeleted: true, updatedAt: now, syncStatus: 'pending' as const }
        : entry
    );
    await persistAndMaybeSync({ ...db, entries: nextEntries });
  };

  const handleSaveOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextState: ShopDbState = {
      ...db,
      opening: {
        cash: toNum(openCash),
        stock: toNum(openStock),
        debt: toNum(openDebt),
        recv: toNum(openRecv),
        issued: toNum(openIssued),
        updatedAt: new Date().toISOString(),
      },
      pendingOpening: true,
    };
    await persistAndMaybeSync(nextState);
    setFeedback({ type: 'ok', text: 'تم حفظ أرصدة البداية' });
  };

  const handleExport = () => {
    const payload = {
      opening: db.opening,
      entries: activeEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'نسخة_حسابات_المحل.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleReset = async () => {
    if (!window.confirm('تحذير: سيتم مسح كل الحركات والأرصدة من هذا الجهاز والسيرفر. هل أنت متأكد؟')) {
      return;
    }
    const blank = createBlankState();
    blank.pendingReset = true;
    fillOpeningForm(blank);
    await persistAndMaybeSync(blank);
  };

  const dotClass = !isOnline ? 'offline' : pendingCount > 0 ? 'pending' : 'online';
  const statusText = !isOnline
    ? `أوفلاين${pendingCount > 0 ? ` • ${pendingCount} بانتظار الرفع` : ''}`
    : isSyncing
      ? 'جاري المزامنة...'
      : pendingCount > 0
        ? `متصل • ${pendingCount} بانتظار الرفع`
        : 'متصل • تمت المزامنة';

  if (!loaded) {
    return (
      <main>
        <p className="note">جاري تحميل البيانات المحلية...</p>
      </main>
    );
  }

  return (
    <>
      <header>
        <div className="header-top">
          <div>
            <h1>حسابات المحل</h1>
            <p>المبيعات • المشتريات • التجار • الشيكات • النقدية والمخزون</p>
          </div>
          <div className="sync-bar" title={syncError ?? undefined}>
            <span className={`sync-dot ${dotClass}`} />
            <span>{statusText}</span>
            {isOnline && (
              <button
                type="button"
                className="sync-btn"
                disabled={isSyncing}
                onClick={() => triggerSync()}
              >
                مزامنة الآن
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        <div className="tabs">
          <button
            type="button"
            className={activeTab === 'home' ? 'active' : ''}
            onClick={() => {
              setActiveTab('home');
              setFeedback(null);
            }}
          >
            الرئيسية
          </button>
          <button
            type="button"
            className={activeTab === 'add' ? 'active' : ''}
            onClick={() => {
              setActiveTab('add');
              setFeedback(null);
            }}
          >
            تسجيل عملية
          </button>
          <button
            type="button"
            className={activeTab === 'history' ? 'active' : ''}
            onClick={() => {
              setActiveTab('history');
              setFeedback(null);
            }}
          >
            الحركة
          </button>
          <button
            type="button"
            className={activeTab === 'settings' ? 'active' : ''}
            onClick={() => {
              setActiveTab('settings');
              fillOpeningForm(db);
              setFeedback(null);
            }}
          >
            رصيد البداية
          </button>
        </div>

        {feedback && (
          <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
            {feedback.text}
          </div>
        )}

        {syncError && isOnline && <div className="alert alert-err">{syncError}</div>}

        {activeTab === 'home' && (
          <section>
            <div className="cards">
              <div className="card">
                <small>قيمة المخزون الحالية</small>
                <strong>{fmtCurrency(totals.stock)}</strong>
                <em>مشتريات − تكلفة البضاعة المباعة</em>
              </div>
              <div className="card">
                <small>مديونية التجار</small>
                <strong>{fmtCurrency(totals.debt)}</strong>
                <em>المتبقي عليك للموردين</em>
              </div>
              <div className="card">
                <small>النقدية المتاحة</small>
                <strong>{fmtCurrency(totals.cash)}</strong>
                <em>داخل المحل / الخزنة</em>
              </div>
              <div className="card">
                <small>شيكات واردة لم تُحصّل</small>
                <strong>{fmtCurrency(totals.recv)}</strong>
                <em>فلوس ليك عند تحصيل الشيكات</em>
              </div>
              <div className="card">
                <small>شيكات صادرة لم تُصرف</small>
                <strong>{fmtCurrency(totals.issued)}</strong>
                <em>التزامات شيكات لم تُصرف بعد</em>
              </div>
              <div className="card">
                <small>صافي المركز</small>
                <strong>{fmtCurrency(totals.net)}</strong>
                <em>المخزون + النقدية + الشيكات الواردة − الديون − الشيكات الصادرة</em>
              </div>
            </div>

            <h2>ملخص اليوم</h2>
            <div className="cards">
              <div className="card">
                <small>مبيعات اليوم</small>
                <strong>{fmtCurrency(todaySummary.sales)}</strong>
              </div>
              <div className="card">
                <small>مشتريات اليوم</small>
                <strong>{fmtCurrency(todaySummary.purchases)}</strong>
              </div>
              <div className="card">
                <small>ربح البيع المسجل اليوم</small>
                <strong>{fmtCurrency(todaySummary.profit)}</strong>
                <em>المبيعات − تكلفة المباع</em>
              </div>
              <div className="card">
                <small>تحصيل شيكات اليوم</small>
                <strong>{fmtCurrency(todaySummary.collected)}</strong>
              </div>
            </div>

            <p className="note">
              صافي المركز تقديري حسب الأرصدة التي تسجلها هنا. الربح يُحسب فقط عندما تدخل تكلفة
              البضاعة التي بعتها، وليس بمجرد تسجيل سعر البيع.
            </p>
          </section>
        )}

        {activeTab === 'add' && (
          <section>
            <h2>تسجيل حركة جديدة</h2>
            <form onSubmit={handleAddEntry}>
              <label>نوع العملية</label>
              <select value={type} onChange={(e) => setType(e.target.value as EntryType)}>
                <option value="purchase">شراء بضاعة من تاجر</option>
                <option value="sale">بيع بضاعة</option>
                <option value="supplierPay">دفع نقدي لتاجر</option>
                <option value="issued">إصدار شيك لتاجر</option>
                <option value="received">استلام شيك من عميل</option>
                <option value="collect">تحصيل / صرف شيك وارد</option>
                <option value="clearIssued">صرف شيك صادر من البنك</option>
                <option value="cashIn">نقدية داخلة أخرى</option>
                <option value="cashOut">مصروف / نقدية خارجة</option>
              </select>

              <div className="grid2">
                <div>
                  <label>التاريخ</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
                </div>
                <div>
                  <label>المبلغ بالجنيه</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="مثلاً 1000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
              </div>

              {type === 'purchase' && (
                <div>
                  <label>المدفوع نقدًا وقت الشراء</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={paid}
                    onChange={(e) => setPaid(e.target.value)}
                  />
                </div>
              )}

              {type === 'sale' && (
                <div>
                  <label>تكلفة البضاعة التي بعتها</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="مثلاً بعتها بـ110 وتكلفتها 100"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                  />
                  <label>المبلغ الذي دخل الخزنة من البيع</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="اتركه مثل قيمة البيع لو البيع نقدي"
                    value={saleCash}
                    onChange={(e) => setSaleCash(e.target.value)}
                  />
                </div>
              )}

              {(type === 'issued' || type === 'received') && (
                <div>
                  <label>رقم الشيك / اسم العميل أو التاجر</label>
                  <input
                    placeholder="اختياري"
                    value={checkNo}
                    onChange={(e) => setCheckNo(e.target.value)}
                  />
                </div>
              )}

              {type === 'issued' && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={reduceDebt}
                    onChange={(e) => setReduceDebt(e.target.checked)}
                  />
                  <span>خصم قيمة الشيك من مديونية التاجر</span>
                </label>
              )}

              {(type === 'purchase' || type === 'supplierPay' || type === 'issued') && (
                <div>
                  <label>اسم التاجر / المورد</label>
                  <input
                    placeholder="اسم التاجر"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                  />
                </div>
              )}

              <label>بيان أو ملاحظات</label>
              <input
                placeholder="تفاصيل مختصرة للعملية"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />

              <button className="primary" type="submit">
                حفظ العملية
              </button>
            </form>

            <p className="note">
              مثال: شراء بـ100 ومدفوع 20 ← المخزون يزيد 100، النقدية تقل 20، ومديونية التاجر تزيد
              80. عند إصدار شيك للتاجر، اختر «إصدار شيك لتاجر» فيقل دينه ويظهر الشيك الصادر منفصلًا.
            </p>
          </section>
        )}

        {activeTab === 'history' && (
          <section>
            <div className="row">
              <h2>سجل الحركات</h2>
              <button type="button" className="secondary" onClick={handleExport}>
                تصدير نسخة
              </button>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>العملية</th>
                    <th>المبلغ</th>
                    <th>البيان</th>
                    <th>الحالة</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {activeEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6}>لا توجد حركات مسجلة</td>
                    </tr>
                  ) : (
                    activeEntries
                      .slice()
                      .reverse()
                      .map((e) => (
                        <tr key={e.id}>
                          <td>{e.date}</td>
                          <td>{ENTRY_LABELS[e.type]}</td>
                          <td>{fmtCurrency(e.amount)}</td>
                          <td>{e.memo || e.supplier || e.checkNo || ''}</td>
                          <td>
                            <span
                              className={`badge ${
                                e.syncStatus === 'synced' ? 'badge-synced' : 'badge-pending'
                              }`}
                            >
                              {e.syncStatus === 'synced' ? 'متزامن' : 'محلي'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => handleDeleteEntry(e.id)}
                            >
                              حذف
                            </button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
            <p className="note">
              تُحفظ البيانات محليًا على جهازك (IndexedDB) للعمل أوفلاين، وتُرفع تلقائيًا للسيرفر
              بمجرد توفر الاتصال بالإنترنت.
            </p>
          </section>
        )}

        {activeTab === 'settings' && (
          <section>
            <h2>أرصدة البداية</h2>
            <form onSubmit={handleSaveOpening}>
              <label>النقدية الموجودة حاليًا</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openCash}
                onChange={(e) => setOpenCash(e.target.value)}
              />
              <label>قيمة البضاعة الموجودة في المحل حاليًا</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openStock}
                onChange={(e) => setOpenStock(e.target.value)}
              />
              <label>إجمالي الديون القديمة للتجار</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openDebt}
                onChange={(e) => setOpenDebt(e.target.value)}
              />
              <label>شيكات واردة قديمة لم تُحصّل</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openRecv}
                onChange={(e) => setOpenRecv(e.target.value)}
              />
              <label>شيكات صادرة قديمة لم تُصرف</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openIssued}
                onChange={(e) => setOpenIssued(e.target.value)}
              />
              <button className="primary" type="submit">
                حفظ أرصدة البداية
              </button>
            </form>
            <div className="actions">
              <button type="button" className="danger" onClick={handleExport}>
                تنزيل نسخة احتياطية كاملة
              </button>
              <button type="button" className="danger" onClick={handleReset}>
                مسح كل البيانات
              </button>
            </div>
            <p className="note">
              أدخل أرصدة المحل الحالية مرة واحدة عند بدء الاستخدام. لا تدخل مشتريات قديمة مرة ثانية
              إذا كنت قد وضعت قيمتها ضمن رصيد المخزون ورصيد الديون.
            </p>
          </section>
        )}
      </main>
    </>
  );
}

export default App;
