export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

export function createFragmentFromTemplate(templateId) {
  const template = document.getElementById(templateId);
  if (!template) throw new Error(`No se encontró la plantilla ${templateId}`);
  return template.content.firstElementChild.cloneNode(true);
}
