import { MAX_AVATAR_DATA_URL_LENGTH } from '../../shared/avatars';

const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export async function fileToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Выберите файл картинки — JPG, PNG или WebP');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Фото больше 15 МБ — выберите файл поменьше');

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Не удалось прочитать это фото — выберите JPG, PNG или WebP'));
      img.src = url;
    });
    const sourceSide = Math.min(image.naturalWidth, image.naturalHeight);
    if (!sourceSide) throw new Error('В файле нет изображения');
    const sx = (image.naturalWidth - sourceSide) / 2;
    const sy = (image.naturalHeight - sourceSide) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Обработка фото в этом браузере недоступна');
    ctx.drawImage(image, sx, sy, sourceSide, sourceSide, 0, 0, 128, 128);

    for (const quality of [0.85, 0.72, 0.6, 0.48]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) return dataUrl;
    }
    throw new Error('Фото получилось слишком сложным — попробуйте другое');
  } finally {
    URL.revokeObjectURL(url);
  }
}
