export type DialogType = 'confirm' | 'prompt';
export type DialogIntent = 'default' | 'danger';

export interface DialogOptions {
  title: string;
  message?: string;
  type?: DialogType;
  value?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
  intent?: DialogIntent;
  headingIcon?: 'warning';
  onConfirm: (val?: string) => void;
  onCancel?: () => void;
}

class DialogStore {
  isOpen = $state(false);
  options = $state<DialogOptions | null>(null);

  open(opts: DialogOptions) {
    this.options = opts;
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
  }

  confirm(opts: Omit<DialogOptions, 'type' | 'value' | 'placeholder'>) {
    this.open({ ...opts, type: 'confirm' });
  }

  prompt(opts: Omit<DialogOptions, 'type'>) {
    this.open({ ...opts, type: 'prompt' });
  }
}

export const dialogStore = new DialogStore();
