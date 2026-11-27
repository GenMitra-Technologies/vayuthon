import { fieldError } from './form-validation';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const controls = (form: HTMLFormElement) => Array.from(form.elements).filter(isControl);
function isControl(element: unknown): element is Control {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
}

/** Delegated listeners also cover forms mounted later by React dashboard tabs. */
export function installFormValidation() {
  const ownedMessages = new WeakMap<Control, string>();
  const errors = new WeakMap<Control, HTMLElement>();
  let nextId = 0;

  function showError(field: Control, message: string) {
    let error = errors.get(field);
    if (!message) {
      if (error) {
        const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== error!.id);
        if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
        else field.removeAttribute('aria-describedby');
        error.remove(); errors.delete(field);
        field.removeAttribute('aria-invalid');
      }
      return;
    }
    if (!error) {
      error = document.createElement('span');
      do { error.id = `field-validation-${++nextId}`; } while (document.getElementById(error.id));
      error.className = 'field-validation-error';
      error.setAttribute('aria-live', 'polite');
      field.insertAdjacentElement('afterend', error);
      errors.set(field, error);
      field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
    }
    error.textContent = message;
    field.setAttribute('aria-invalid', 'true');
  }

  function validate(field: Control, display: boolean) {
    if (ownedMessages.get(field) === field.validationMessage) field.setCustomValidity('');
    ownedMessages.delete(field);
    if (!field.willValidate) { showError(field, ''); return; }
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && !['checkbox', 'radio', 'file', 'hidden', 'submit', 'button', 'reset', 'range', 'color'].includes(field.type))) {
      const message = fieldError(field.value, {
        type: field.type, required: field.required,
        minLength: field.minLength, maxLength: field.maxLength,
        min: field instanceof HTMLInputElement ? field.min : undefined,
        max: field instanceof HTMLInputElement ? field.max : undefined,
      });
      // Preserve business-specific custom errors installed by the form itself.
      if (message && !field.validity.customError) { field.setCustomValidity(message); ownedMessages.set(field, message); }
    }
    if (display || errors.has(field)) showError(field, field.validity.valid ? '' : field.validationMessage);
  }

  function validateForm(form: HTMLFormElement) {
    const fields = controls(form);
    fields.forEach(field => validate(field, true));
    return fields.find(field => field.willValidate && !field.validity.valid);
  }
  const submit = (event: Event) => {
    if (!(event.target instanceof HTMLFormElement) || event.target.dataset.formValidation === 'custom') return;
    const invalid = validateForm(event.target);
    if (invalid) {
      event.preventDefault(); event.stopImmediatePropagation();
      invalid.focus(); invalid.reportValidity();
    }
  };
  const invalid = (event: Event) => { if (isControl(event.target) && event.target.form?.dataset.formValidation !== 'custom') validate(event.target, true); };
  const edit = (event: Event) => { if (isControl(event.target) && event.target.form && event.target.form.dataset.formValidation !== 'custom') validate(event.target, event.type === 'focusout'); };
  const reset = (event: Event) => {
    if (event.target instanceof HTMLFormElement) controls(event.target).forEach(field => {
      if (ownedMessages.has(field)) { field.setCustomValidity(''); ownedMessages.delete(field); }
      showError(field, '');
    });
  };
  document.addEventListener('submit', submit, true);
  document.addEventListener('invalid', invalid, true);
  document.addEventListener('input', edit, true);
  document.addEventListener('change', edit, true);
  document.addEventListener('focusout', edit, true);
  document.addEventListener('reset', reset, true);
  return () => {
    document.removeEventListener('submit', submit, true);
    document.removeEventListener('invalid', invalid, true);
    document.removeEventListener('input', edit, true);
    document.removeEventListener('change', edit, true);
    document.removeEventListener('focusout', edit, true);
    document.removeEventListener('reset', reset, true);
  };
}
