// Tell Bing, Yandex and other IndexNow engines that the sitemap pages changed.
// Run after a deploy: node scripts/indexnow.mjs   (the key file is public/6a92f2e0edc14f9dff45a5eb30496c91.txt)
const host = "emuly.xyz";
const key = "6a92f2e0edc14f9dff45a5eb30496c91";
const xml = await (await fetch(`https://${host}/sitemap.xml`)).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
});
console.log(`IndexNow: ${res.status} for ${urlList.length} URLs`);
if (!res.ok && res.status !== 202) process.exit(1);
