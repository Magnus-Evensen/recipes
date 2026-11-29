// Content stores portable image paths. Older preview plans may already contain
// the deployment prefix; normalize those when displaying them as well.
export function recipeImageUrl(image, basePath = '') {
  if (!image) return undefined;
  if (/^(?:https?:)?\/\//i.test(image)) return image;
  const base = basePath.replace(/\/$/, '');
  let path = image.startsWith('/') ? image : `/${image}`;
  if (base) {
    while (path.startsWith(`${base}/`)) path = path.slice(base.length);
  }
  return `${base}${path}`;
}
