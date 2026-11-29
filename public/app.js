// Client-side helpers: delete confirmation, instant form feedback, small UX touches.
// (The server re-validates everything - this is only for a faster user experience.)
(function () {
  // Delete confirmation dialog
  const dialog = document.getElementById('confirm-delete');
  let pendingForm = null;
  document.querySelectorAll('form.js-delete').forEach((form) => {
    form.addEventListener('submit', (e) => {
      if (form.dataset.confirmed === '1') return;
      e.preventDefault();
      const name = form.dataset.name || 'this student';
      if (dialog && typeof dialog.showModal === 'function') {
        pendingForm = form;
        document.getElementById('confirm-name').textContent = name;
        dialog.showModal();
      } else if (window.confirm('Delete ' + name + '? This cannot be undone.')) {
        form.dataset.confirmed = '1';
        form.submit();
      }
    });
  });
  if (dialog) {
    dialog.addEventListener('close', () => {
      if (dialog.returnValue === 'confirm' && pendingForm) {
        pendingForm.dataset.confirmed = '1';
        pendingForm.submit();
      }
      pendingForm = null;
    });
  }

  // Instant field validation before submitting
  document.querySelectorAll('form.js-validate').forEach((form) => {
    const showError = (input) => {
      const wrap = input.closest('.field');
      let p = wrap.querySelector('.error');
      const hint = wrap.querySelector('.hint');
      if (input.validity.valid) {
        wrap.classList.remove('has-error');
        if (p) p.remove();
        if (hint) hint.hidden = false;
        return;
      }
      if (hint) hint.hidden = true;
      wrap.classList.add('has-error');
      if (!p) {
        p = document.createElement('p');
        p.className = 'error client';
        wrap.appendChild(p);
      }
      const label = wrap.querySelector('label').childNodes[0].textContent.trim();
      if (input.validity.valueMissing) p.textContent = label + ' is required.';
      else if (input.validity.tooShort) p.textContent = label + ' must be at least ' + input.minLength + ' characters.';
      else if (input.validity.typeMismatch) p.textContent = 'Enter a valid ' + label.toLowerCase() + '.';
      else p.textContent = input.validationMessage;
    };
    form.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => input.closest('.field').classList.contains('has-error') && showError(input));
    });
    form.addEventListener('submit', (e) => {
      const inputs = Array.from(form.querySelectorAll('input'));
      inputs.forEach(showError);
      const bad = inputs.find((i) => !i.validity.valid);
      if (bad) {
        e.preventDefault();
        bad.focus();
      }
    });
  });

  // Filters: apply immediately when a dropdown changes
  document.querySelectorAll('.toolbar select').forEach((s) => s.addEventListener('change', () => s.form.submit()));

  // Dismiss flash messages, and remove ?msg= from the URL so refresh doesn't repeat it
  document.querySelectorAll('.flash-close').forEach((b) => b.addEventListener('click', () => b.parentElement.remove()));
  const url = new URL(window.location.href);
  if (url.searchParams.has('msg')) {
    url.searchParams.delete('msg');
    url.searchParams.delete('name');
    window.history.replaceState(null, '', url.pathname + url.search);
  }
})();
