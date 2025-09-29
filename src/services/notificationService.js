const containerId = 'toast-container';

export const notificationService = {
  show(message, options = {}) {
    const { type = 'default', duration = 3000 } = options;
    let container = document.getElementById(containerId);
    if (!container) {
      container = document.createElement('div');
      container.id = containerId;
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type !== 'default' ? `toast--${type}` : ''}`.trim();
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('fade-enter');
      requestAnimationFrame(() => toast.classList.add('fade-enter-active'));
    }, 16);

    window.setTimeout(() => {
      toast.remove();
      if (!container.children.length) {
        container.remove();
      }
    }, duration);
  }
};
