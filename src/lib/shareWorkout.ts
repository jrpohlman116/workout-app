import { buildShareImageBlob, type ShareImageParams } from './shareImage';

const FILE_NAME = 'ironform-workout.png';

/**
 * Shares a workout as an image: the native share sheet where it takes files,
 * otherwise a download. Resolves 'cancelled' when the lifter closes the share
 * sheet, which isn't a failure. Throws when the image can't be made.
 */
export async function shareWorkoutImage(params: ShareImageParams, text: string): Promise<'shared' | 'cancelled'> {
  const blob = await buildShareImageBlob(params);
  if (!blob) throw new Error('Image generation unavailable');

  const file = new File([blob], FILE_NAME, { type: 'image/png' });
  const shareData: ShareData & { files: File[] } = { files: [file], title: 'Ironform', text };

  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
      await navigator.share(shareData);
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = FILE_NAME;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }
    return 'shared';
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
    throw error;
  }
}
