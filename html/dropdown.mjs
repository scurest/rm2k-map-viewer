class Dropdown {
  constructor(dropdownEl) {
    this.dropdown = dropdownEl;
    this.toggle = dropdownEl.querySelector('[data-dropdown-toggle]');
    this.menu = dropdownEl.querySelector('[data-dropdown-menu]');

    this.isOpen = false;

    this.handleToggleClick = this.handleToggleClick.bind(this);
    this.handleMenuClick = this.handleMenuClick.bind(this);
    this.handleDocumentClick = this.handleDocumentClick.bind(this);
    this.handleKeydown = this.handleKeydown.bind(this);

    this.init();
  }

  init() {
    this.toggle.addEventListener('click', this.handleToggleClick);
    this.menu.addEventListener('click', this.handleMenuClick);
    document.addEventListener('click', this.handleDocumentClick);
    document.addEventListener('keydown', this.handleKeydown);

    // ARIA defaults
    this.toggle.setAttribute('aria-expanded', 'false');
    this.menu.setAttribute('aria-hidden', 'true');
  }

  handleToggleClick(e) {
    e.preventDefault();
    this.isOpen ? this.close() : this.open();
  }

  handleDocumentClick(e) {
    if (!this.dropdown.contains(e.target)) {
      this.close();
    }
  }

  handleKeydown(e) {
    if (e.key === 'Escape') {
      this.close();
      this.toggle.focus();
    }
  }

  handleMenuClick(e) {
    // Only close if a menu item (link) was clicked
    if (e.target.closest('a')) {
      this.close();
    }
  }

  open() {
    this.isOpen = true;
    this.dropdown.classList.add('is-open');
    this.toggle.setAttribute('aria-expanded', 'true');
    this.menu.setAttribute('aria-hidden', 'false');
  }

  close() {
    this.isOpen = false;
    this.dropdown.classList.remove('is-open');
    this.toggle.setAttribute('aria-expanded', 'false');
    this.menu.setAttribute('aria-hidden', 'true');
  }
}

export default Dropdown;
