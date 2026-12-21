export type ImagePreviewProps = {
  src: string;
  alt?: string;
  description?: string;
  presentation: { type: 'inline' } | {
    type: 'fullscreen';
    open: boolean;
    thumbnail?: HTMLImageElement;
    onClose: () => void;
  };
};
