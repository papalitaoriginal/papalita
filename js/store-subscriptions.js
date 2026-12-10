(() => {
  'use strict';

  const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  const calendar = new Intl.DateTimeFormat('en-PH', {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: 'Asia/Manila'
  });
  const displayDate = value => value ? calendar.format(new Date(value)) : '—';
  const paymentStatus = { pending: 'Pending review', confirmed: 'Confirmed', rejected: 'Needs correction' };
  const fallbackSeenIds = new Set();
  const activeInboxes = new Map();
  let activeMerchantView = null;

  function playNoticeChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch (_) {}
  }

  function getSeenNoticeIds(storeId) {
    const key = 'papalita_billing_seen_' + storeId;
    try {
      const raw = window.sessionStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return fallbackSeenIds;
    }
  }

  function markNoticeIdsSeen(storeId, ids) {
    const key = 'papalita_billing_seen_' + storeId;
    const seen = getSeenNoticeIds(storeId);
    for (const id of ids) seen.add(id);
    try {
      window.sessionStorage.setItem(key, JSON.stringify([...seen]));
    } catch {
      for (const id of ids) fallbackSeenIds.add(id);
    }
  }

  function card(parent, title, detail) {
    const section = document.createElement('section');
    section.className = 'ps-card';
    const heading = document.createElement('h2');
    heading.textContent = title;
    section.append(heading);
    if (detail) line(section, detail);
    parent.append(section);
    return section;
  }

  function line(parent, value) {
    const paragraph = document.createElement('p');
    paragraph.textContent = value;
    parent.append(paragraph);
    return paragraph;
  }

  function button(parent, label, type = 'button') {
    const control = document.createElement('button');
    control.className = 'ps-button';
    control.type = type;
    control.textContent = label;
    parent.append(control);
    return control;
  }

  function field(parent, label, tag, attributes) {
    const wrapper = document.createElement('label');
    wrapper.className = 'ps-field';
    wrapper.append(label);
    const input = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) input.setAttribute(key, value);
    wrapper.append(input);
    parent.append(wrapper);
    return input;
  }

  function periodLabel(record, now) {
    if (Date.parse(record.trial_ends_at) > now) return 'Free trial';
    if (Date.parse(record.paid_through) > now) return 'Active subscription';
    return record.trial_ends_at || record.paid_through ? 'Expired' : 'Not subscribed';
  }

  async function rpc(db, name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        if (name === 'papalita_billing_admin_adjust') {
          throw new Error('Run the papalita_billing_admin_adjust SQL function in Supabase first.');
        }
        throw new Error('Subscriptions are being set up. Please try again later.');
      }
      throw error;
    }
    return data;
  }

  function submit(control, feedback, run) {
    if (control.disabled) return;
    control.disabled = true;
    feedback.textContent = '';
    return run().catch(error => {
      feedback.textContent = error.message || 'Unable to save. Please try again.';
    }).finally(() => {
      control.disabled = false;
    });
  }

  function showNoticePopup(db, storeId, notices, onMarkedRead) {
    if (!Array.isArray(notices) || !notices.length) return false;
    if (document.getElementById('ps-billing-notice-modal')) return false;

    const seen = getSeenNoticeIds(storeId);
    const unseen = notices.filter(item => item && item.id && !seen.has(item.id));
    if (!unseen.length) return false;

    const ids = unseen.map(item => item.id);
    markNoticeIdsSeen(storeId, ids);

    const overlay = document.createElement('div');
    overlay.id = 'ps-billing-notice-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'ps-billing-notice-modal-title');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '9999',
      background: 'rgba(15, 23, 42, 0.55)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px'
    });

    const dialog = document.createElement('div');
    dialog.className = 'ps-card';
    Object.assign(dialog.style, {
      background: '#ffffff',
      borderRadius: '14px',
      borderLeft: '5px solid #087f45',
      maxWidth: '440px',
      width: '100%',
      maxHeight: '85vh',
      overflowY: 'auto',
      padding: '20px',
      margin: '0',
      boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)'
    });
    overlay.append(dialog);

    const badgeTag = document.createElement('span');
    badgeTag.textContent = 'Subscription Update';
    Object.assign(badgeTag.style, {
      display: 'inline-block',
      fontSize: '12px',
      fontWeight: '600',
      color: '#087f45',
      background: '#e7f7ef',
      padding: '3px 10px',
      borderRadius: '999px',
      marginBottom: '10px'
    });
    dialog.append(badgeTag);

    unseen.forEach((notice, index) => {
      const itemWrap = document.createElement('div');
      if (index > 0) {
        Object.assign(itemWrap.style, {
          borderTop: '1px solid #e2e8f0',
          marginTop: '12px',
          paddingTop: '12px'
        });
      }
      const heading = document.createElement('h2');
      if (index === 0) heading.id = 'ps-billing-notice-modal-title';
      heading.textContent = notice.title;
      heading.style.margin = '0 0 6px 0';
      itemWrap.append(heading);

      line(itemWrap, notice.message);
      const stamp = line(itemWrap, displayDate(notice.created_at));
      stamp.style.fontSize = '12px';
      stamp.style.opacity = '0.75';
      dialog.append(itemWrap);
    });

    const actions = document.createElement('div');
    actions.className = 'ps-toolbar';
    actions.style.marginTop = '16px';
    dialog.append(actions);

    const acknowledge = button(actions, 'Got it, mark as read');
    Object.assign(acknowledge.style, {
      background: '#087f45',
      color: '#ffffff',
      borderColor: '#087f45'
    });

    const closeBtn = button(actions, 'Close');
    const feedback = line(dialog, '');
    feedback.setAttribute('role', 'status');

    function cleanup() {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') cleanup();
    }

    overlay.addEventListener('click', event => {
      if (event.target === overlay) cleanup();
    });
    document.addEventListener('keydown', onKeyDown);

    closeBtn.onclick = cleanup;

    acknowledge.onclick = () => submit(acknowledge, feedback, async () => {
      await rpc(db, 'papalita_billing_read_notice', {
        p_store: storeId,
        p_notice_id: unseen.length === 1 ? unseen[0].id : null
      });
      cleanup();
      if (onMarkedRead) onMarkedRead(ids);
    });

    document.body.append(overlay);
    acknowledge.focus();
    return true;
  }

  function renderNoticeCard(parent, db, storeId, notice, onRead, onViewSubscription) {
    const box = card(parent, notice.title, notice.message);
    box.style.borderLeft = '4px solid #087f45';
    box.style.background = '#f3faf6';
    line(box, displayDate(notice.created_at));

    const actions = document.createElement('div');
    actions.className = 'ps-toolbar';
    box.append(actions);

    if (onViewSubscription) {
      button(actions, 'View subscription').onclick = onViewSubscription;
    }

    const mark = button(actions, 'Mark as read');
    const feedback = line(box, '');
    feedback.setAttribute('role', 'status');
    mark.onclick = () => submit(mark, feedback, async () => {
      await rpc(db, 'papalita_billing_read_notice', {
        p_store: storeId,
        p_notice_id: notice.id
      });
      box.remove();
      if (onRead) onRead(notice.id);
    });
  }

  // The merchant portal redraws on order refreshes. Keep this element and its
  // form state when the same store's subscription page is redrawn.
  function merchant(target, db, storeId, toast) {
    const connected = () => target.isConnected;
    async function load() {
      const [data, notices] = await Promise.all([
        rpc(db, 'papalita_billing_store', { p_store: storeId }),
        rpc(db, 'papalita_billing_get_notices', { p_store: storeId }).catch(() => [])
      ]);
      if (!connected()) return;
      target.replaceChildren();
      const toolbar = document.createElement('div');
      toolbar.className = 'ps-toolbar';
      target.append(toolbar);
      button(toolbar, 'Refresh status').onclick = refresh;

      if (Array.isArray(notices) && notices.length) {
        const openedPopup = showNoticePopup(db, storeId, notices, () => {
          if (connected()) void refresh();
        });
        if (!openedPopup && toast) {
          toast(notices[0].title);
        }
        for (const notice of notices) {
          renderNoticeCard(target, db, storeId, notice, () => {
            activeInboxes.get(storeId)?.refreshNow?.();
          });
        }
      }

      const now = Date.parse(data.now);
      const current = card(target, periodLabel(data, now));
      if (data.trial_ends_at) line(current, 'Free trial ends ' + displayDate(data.trial_ends_at));
      if (data.paid_through) line(current, 'Paid through ' + displayDate(data.paid_through));
      if (!data.trial_ends_at && !data.paid_through) {
        line(current, 'Try the Papalita Merchant Portal free for 7 days.');
        const trial = button(current, 'Start 7-day free trial');
        const feedback = line(current, '');
        feedback.setAttribute('role', 'status');
        trial.onclick = () => submit(trial, feedback, async () => {
          await rpc(db, 'papalita_billing_start_trial', { p_store: storeId });
          if (connected()) { toast('Free trial started.'); await refresh(); }
        });
      }

      const plan = card(target, 'Monthly subscription');
      if (data.monthly_fee == null) {
        line(plan, 'Papalita will post your monthly rate and payment instructions here.');
      } else {
        const amount = line(plan, currency.format(data.monthly_fee) + ' / month');
        amount.className = 'ps-amount';
        if (data.payment_instructions) line(plan, data.payment_instructions);
      }
      const pending = data.payments.some(payment => payment.status === 'pending');
      if (pending) {
        line(plan, 'Your payment is waiting for Papalita to confirm it.');
      } else if (data.monthly_fee != null && data.payment_instructions) {
        const form = document.createElement('form');
        plan.append(form);
        line(form, 'After paying the amount above, enter the reference from your receipt.');
        const reference = field(form, 'Payment reference', 'input', {
          required: '', minlength: '3', maxlength: '80', autocomplete: 'off'
        });
        const save = button(form, data.paid_through ? 'Submit renewal payment' : 'Submit payment', 'submit');
        const feedback = line(form, '');
        feedback.setAttribute('role', 'status');
        form.onsubmit = event => {
          event.preventDefault();
          return submit(save, feedback, async () => {
            await rpc(db, 'papalita_billing_submit', {
              p_store: storeId, p_amount: data.monthly_fee, p_reference: reference.value.trim()
            });
            if (connected()) { toast('Payment submitted for review.'); await refresh(); }
          });
        };
      }

      if (data.payments.length) {
        const history = card(target, 'Recent payments');
        for (const payment of data.payments) {
          const row = document.createElement('div');
          row.className = 'ps-history-row';
          line(row, currency.format(payment.amount) + ' · ' + paymentStatus[payment.status]);
          line(row, payment.reference + ' · ' + displayDate(payment.submitted_at));
          if (payment.period_ends_at) line(row, 'Covered through ' + displayDate(payment.period_ends_at));
          if (payment.review_note) line(row, payment.review_note);
          history.append(row);
        }
      }
    }

    async function refresh() {
      target.textContent = 'Loading your subscription…';
      try {
        await load();
      } catch (error) {
        if (!connected()) return;
        target.replaceChildren();
        const issue = card(target, 'Unable to load your subscription', error.message);
        button(issue, 'Try again').onclick = refresh;
      }
    }

    activeMerchantView = {
      storeId,
      refresh: () => { if (connected()) void refresh(); }
    };

    void refresh();
  }

  function admin(target, db, toast) {
    const pageSize = 20;
    let offset = 0;

    async function load() {
      const stores = await rpc(db, 'papalita_billing_admin_stores', { p_offset: offset });
      if (!target.isConnected) return;
      if (!stores.length && offset > 0) {
        offset -= pageSize;
        return load();
      }
      target.replaceChildren();
      if (!stores.length) {
        card(target, 'No approved stores yet', 'Approved stores will appear here so you can set their monthly subscription rates.');
        return;
      }
      const navigation = document.createElement('div');
      navigation.className = 'ps-toolbar';
      target.append(navigation);
      button(navigation, 'Refresh').onclick = refresh;
      if (offset > 0) button(navigation, 'Previous').onclick = () => { offset -= pageSize; void refresh(); };
      if (stores.length > pageSize) button(navigation, 'Next').onclick = () => { offset += pageSize; void refresh(); };

      for (const store of stores.slice(0, pageSize)) {
        const section = card(target, store.store_name, periodLabel(store, Date.parse(store.checked_at)));
        if (store.trial_ends_at) line(section, 'Free trial ends ' + displayDate(store.trial_ends_at));
        if (store.paid_through) line(section, 'Paid through ' + displayDate(store.paid_through));

        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = store.monthly_fee == null ? 'Set monthly rate' : 'Edit monthly rate';
        details.append(summary);
        section.append(details);
        const form = document.createElement('form');
        details.append(form);
        const fee = field(form, 'Monthly rate (₱)', 'input', {
          type: 'number', min: '0.01', max: '99999999.99', step: '0.01', required: ''
        });
        fee.value = store.monthly_fee ?? '';
        const instructions = field(form, 'Payment instructions shown to the store', 'textarea', {
          maxlength: '600', rows: '3', required: ''
        });
        instructions.value = store.payment_instructions ?? '';
        const save = button(form, 'Save monthly rate', 'submit');
        const feedback = line(form, '');
        feedback.setAttribute('role', 'status');
        form.onsubmit = event => {
          event.preventDefault();
          return submit(save, feedback, async () => {
            await rpc(db, 'papalita_billing_admin_offer', {
              p_store: store.store_id, p_fee: fee.value, p_instructions: instructions.value.trim()
            });
            if (target.isConnected) { feedback.textContent = 'Monthly rate saved.'; toast('Monthly rate saved.'); }
          });
        };

        // Edit / Reset subscription (Freebies) + Store Notification
        const adjustDetails = document.createElement('details');
        const adjustSummary = document.createElement('summary');
        adjustSummary.textContent = 'Edit / Reset subscription (Freebies)';
        adjustDetails.append(adjustSummary);
        section.append(adjustDetails);

        const adjustForm = document.createElement('form');
        adjustDetails.append(adjustForm);

        const action = field(adjustForm, 'Action', 'select', { required: '' });
        for (const [value, label] of [
          ['reset_trial', 'Reset to fresh (Store can claim 7-day free trial again)'],
          ['grant_trial', 'Grant free trial / freebie days'],
          ['grant_paid', 'Extend active subscription (Freebie days)'],
          ['expire_now', 'End / Expire subscription now']
        ]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          action.append(option);
        }

        const days = field(adjustForm, 'Freebie days to add', 'input', {
          type: 'number', min: '1', max: '365', step: '1', value: '7'
        });
        days.parentElement.hidden = true;

        const customNote = field(adjustForm, 'Notification message to store (optional)', 'input', {
          maxlength: '240',
          placeholder: 'Leave blank for default notif (e.g. Freebie promo para sa imong store!)'
        });

        action.onchange = () => {
          const needsDays = action.value === 'grant_trial' || action.value === 'grant_paid';
          days.parentElement.hidden = !needsDays;
          days.required = needsDays;
        };

        const applyAdjust = button(adjustForm, 'Apply & notify store', 'submit');
        const adjustFeedback = line(adjustForm, '');
        adjustFeedback.setAttribute('role', 'status');

        adjustForm.onsubmit = event => {
          event.preventDefault();
          const selected = action.value;
          const freebieDays = ['grant_trial', 'grant_paid'].includes(selected) ? Number(days.value) : 0;
          const confirmMessages = {
            reset_trial: `Reset ${store.store_name}'s subscription so they can claim a fresh 7-day free trial again? They will receive a notification.`,
            grant_trial: `Grant ${freebieDays} freebie trial day(s) to ${store.store_name} and send a notification?`,
            grant_paid: `Extend ${store.store_name}'s active subscription by ${freebieDays} freebie day(s) and send a notification?`,
            expire_now: `End ${store.store_name}'s active trial/subscription immediately and notify them?`
          };
          if (!window.confirm(confirmMessages[selected])) return;

          return submit(applyAdjust, adjustFeedback, async () => {
            await rpc(db, 'papalita_billing_admin_adjust', {
              p_store: store.store_id,
              p_action: selected,
              p_days: freebieDays,
              p_note: customNote.value.trim()
            });
            if (target.isConnected) {
              toast('Store subscription updated & notification sent.');
              await refresh();
            }
          });
        };

        if (!store.payment_id) continue;
        const review = document.createElement('form');
        review.className = 'ps-history-row';
        section.append(review);
        line(review, 'Pending payment · ' + currency.format(store.payment_amount));
        line(review, 'Reference ' + store.payment_reference + ' · ' + displayDate(store.payment_submitted_at));
        const decision = field(review, 'Decision', 'select', { required: '' });
        for (const [value, label] of [
          ['', 'Choose a decision'], ['confirm', 'Confirm received payment'], ['reject', 'Request correction']
        ]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          decision.append(option);
        }
        const note = field(review, 'Reason for correction', 'input', { maxlength: '240' });
        note.parentElement.hidden = true;
        decision.onchange = () => {
          const correction = decision.value === 'reject';
          note.parentElement.hidden = !correction;
          note.required = correction;
        };
        const apply = button(review, 'Save decision', 'submit');
        const result = line(review, '');
        result.setAttribute('role', 'status');
        review.onsubmit = event => {
          event.preventDefault();
          if (!['confirm', 'reject'].includes(decision.value)) return;
          const confirmPayment = decision.value === 'confirm';
          if (confirmPayment && !window.confirm('Have you verified that this payment was received?')) return;
          return submit(apply, result, async () => {
            await rpc(db, 'papalita_billing_admin_review', {
              p_payment: store.payment_id, p_confirm: confirmPayment, p_note: note.value.trim()
            });
            if (target.isConnected) { toast(confirmPayment ? 'Payment confirmed.' : 'Correction requested.'); await refresh(); }
          });
        };
      }
    }

    async function refresh() {
      target.textContent = 'Loading store subscriptions…';
      try {
        await load();
      } catch (error) {
        if (!target.isConnected) return;
        target.replaceChildren();
        const issue = card(target, 'Unable to load subscriptions', error.message);
        button(issue, 'Try again').onclick = refresh;
      }
    }
    return refresh();
  }

  function reminderInbox(db, storeId, badge) {
    if (activeInboxes.has(storeId)) {
      const existing = activeInboxes.get(storeId);
      existing.setBadge(badge);
      existing.updateBadge();
      return existing.api;
    }

    let badgeGetter = badge;
    let cached = null;
    let notices = [];
    let checkedAt = 0;
    let pending;
    let readExpiry;
    const knownNoticeIds = new Set();
    let initialized = false;

    function showBadge() {
      const element = typeof badgeGetter === 'function' ? badgeGetter() : null;
      const hasRenewal = Boolean(cached?.unread && cached.expires_at !== readExpiry);
      const hasNotice = notices.length > 0;
      if (element) element.hidden = !(hasRenewal || hasNotice);
    }

    function load(force = false) {
      if (!pending && (force || Date.now() - checkedAt >= 30 * 1000)) {
        pending = Promise.all([
          rpc(db, 'papalita_billing_renewal_reminder', { p_store: storeId }),
          rpc(db, 'papalita_billing_get_notices', { p_store: storeId }).catch(() => [])
        ])
          .then(([reminderData, noticeData]) => {
            cached = reminderData;
            notices = Array.isArray(noticeData) ? noticeData : [];

            const hasBrandNew = notices.some(n => n?.id && !knownNoticeIds.has(n.id));
            notices.forEach(n => { if (n?.id) knownNoticeIds.add(n.id); });

            if (hasBrandNew && initialized) {
              playNoticeChime();
              if (activeMerchantView?.storeId === storeId) {
                activeMerchantView.refresh();
              }
            }
            initialized = true;

            showNoticePopup(db, storeId, notices, readIds => {
              notices = notices.filter(item => !readIds.includes(item.id));
              showBadge();
              if (activeMerchantView?.storeId === storeId) {
                activeMerchantView.refresh();
              }
            });
          })
          .finally(() => {
            checkedAt = Date.now();
            pending = null;
            showBadge();
          });
      }
      return pending;
    }

    function updateBadge() {
      showBadge();
      load()?.catch(() => {});
    }

    // Live Supabase Realtime listener para sa billing notices ug subscription updates
    if (db?.channel && storeId) {
      const channelName = 'ps-store-notices-' + storeId;
      db.getChannels?.().forEach(ch => {
        if (ch.topic === 'realtime:' + channelName) db.removeChannel(ch);
      });
      db.channel(channelName)
        .on('postgres_changes', { event: '*', schema: 'public', filter: `store_id=eq.${storeId}` }, () => {
          load(true)?.catch(() => {});
        })
        .subscribe();
    }

    // Instant check inig balik sa merchant sa browser tab
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        load(true)?.catch(() => {});
      }
    });

    async function open(target, onRenew) {
      target.textContent = 'Loading subscription notifications…';
      try {
        await load(true);
        if (!target.isConnected) return;
        target.replaceChildren();

        const reminder = cached;
        if (!reminder && !notices.length) {
          line(target, 'No subscription reminders or notifications.');
          return;
        }

        for (const notice of notices) {
          renderNoticeCard(
            target,
            db,
            storeId,
            notice,
            readId => {
              notices = notices.filter(item => item.id !== readId);
              showBadge();
              if (!target.children.length) {
                line(target, 'No subscription reminders or notifications.');
              }
            },
            onRenew
          );
        }

        if (reminder) {
          const expires = displayDate(reminder.expires_at);
          const remaining = Date.parse(reminder.expires_at) - Date.parse(reminder.checked_at);
          const days = Math.ceil(remaining / 86400000);
          const detail = remaining <= 0
            ? 'Your store subscription expired on ' + expires + '.'
            : 'Your store subscription expires ' +
              (days > 1 ? 'in ' + days + ' days, on ' : 'on ') + expires + '.';
          const alert = card(target, 'Subscription renewal reminder', detail);
          const actions = document.createElement('div');
          actions.className = 'ps-toolbar';
          alert.append(actions);
          button(actions, 'View subscription').onclick = onRenew;
          if (reminder.unread && readExpiry !== reminder.expires_at) {
            const mark = button(actions, 'Mark as read');
            const feedback = line(alert, '');
            feedback.setAttribute('role', 'status');
            mark.onclick = () => submit(mark, feedback, async () => {
              await rpc(db, 'papalita_billing_read_renewal_reminder', {
                p_store: storeId, p_expires_at: reminder.expires_at
              });
              readExpiry = reminder.expires_at;
              showBadge();
              mark.remove();
            });
          }
        }
      } catch (error) {
        if (!target.isConnected) return;
        target.replaceChildren();
        line(target, error.message || 'Unable to load notifications.');
        button(target, 'Try again').onclick = () => open(target, onRenew);
      }
    }

    const api = { updateBadge, open };
    activeInboxes.set(storeId, {
      api,
      setBadge: nextBadge => { badgeGetter = nextBadge; },
      refreshNow: () => { load(true)?.catch(() => {}); }
    });

    // Check immediately when the merchant portal initializes the inbox
    load(true)?.catch(() => {});

    return api;
  }

  window.PapalitaStoreSubscriptions = { merchant, admin, reminderInbox };
})();
