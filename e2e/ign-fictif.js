/* IGN simulé : relief plat à 1000 m, photo grise. Rend la liste des adresses demandées. */
var GRIS = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC',
  'base64'
);

export async function ign(page) {
  var urls = [];
  await page.route('https://data.geopf.fr/**', function (route) {
    var u = new URL(route.request().url());
    urls.push(u);
    var cors = { 'access-control-allow-origin': '*' };
    if (u.pathname === '/wmts') return route.fulfill({ headers: cors, contentType: 'image/png', body: GRIS });
    var n = Number(u.searchParams.get('WIDTH')) * Number(u.searchParams.get('HEIGHT'));
    route.fulfill({
      headers: cors,
      contentType: 'image/x-bil;bits=32',
      body: Buffer.from(new Float32Array(n).fill(1000).buffer)
    });
  });
  return urls;
}
