type ImageBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type ImagePose = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
};

export function thumbnailPose(thumbnail: ImageBox, image: ImageBox): ImagePose {
  return {
    x: thumbnail.left + thumbnail.width / 2 - (image.left + image.width / 2),
    y: thumbnail.top + thumbnail.height / 2 - (image.top + image.height / 2),
    scaleX: thumbnail.width / image.width,
    scaleY: thumbnail.height / image.height,
    rotation: 0,
  };
}

export function imageZoomTransform(source: ImagePose, viewer: ImagePose, progress: number): string {
  const lerp = (start: number, end: number) => start + (end - start) * progress;
  const x = lerp(source.x, viewer.x);
  const y = lerp(source.y, viewer.y);
  const rotation = lerp(source.rotation, viewer.rotation);
  const scaleX = lerp(source.scaleX, viewer.scaleX);
  const scaleY = lerp(source.scaleY, viewer.scaleY);
  return `translate3d(${x}px, ${y}px, 0) rotate(${rotation}deg) scale(${scaleX}, ${scaleY})`;
}
