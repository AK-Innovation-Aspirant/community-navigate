import {access} from 'node:fs/promises';
import QRCode from 'qrcode';

const [address,output] = process.argv.slice(2);
if (!address || !output) {
  console.error('Usage: npm run qr -- https://<host>/community-navigate/<community-slug>/ <output.png>');
  process.exitCode=1;
} else {
  try {
    const url=new URL(address);
    const slug=url.pathname.match(/^\/community-navigate\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/)?.[1];
    if (url.protocol !== 'https:' || !slug || url.username || url.password || url.search || url.hash) {
      throw Error('Supply a clean HTTPS community URL under /community-navigate/<community-slug>/.');
    }
    await access(new URL(`../public/communities/${slug}/community.json`,import.meta.url));
    url.pathname = url.pathname.replace(/\/?$/, '/');
    await QRCode.toFile(output,url.href,{width:640,margin:4,errorCorrectionLevel:'M'});
    console.log(`Saved ${output} for ${url.href}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode=1;
  }
}
