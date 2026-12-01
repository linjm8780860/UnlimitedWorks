export const BIZYAIR_RECAPTCHA_SITE_KEY =
  '6Lea-xguAAAAACT23nJolMQFTp5mXWZpg2dmuw3J';

export function getBizyairRecaptchaSiteKey() {
  return (
    process.env.NEXT_PUBLIC_BIZYAIR_RECAPTCHA_SITE_KEY?.trim() ||
    BIZYAIR_RECAPTCHA_SITE_KEY
  );
}
