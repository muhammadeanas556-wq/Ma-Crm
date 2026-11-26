# MA CRM — Central Logo System

Ek hi logo, har jagah. Admin Panel → Team/Settings → **CRM Logo** se upload karein — baaqi sab khud update hota hai. Koi HTML/CSS edit ya dobara deploy nahi chahiye.

## Kya kya update hota hai

| Jagah | URL | Size |
|---|---|---|
| Sidebar, login screen, settings preview, monthly report | `/brand/logo?v=…` | original |
| Browser tab favicon | `/favicon.ico`, `/favicon-32.png` | 32×32 |
| iPhone/iPad "Add to Home Screen" | `/apple-touch-icon.png` | 180×180 |
| PWA / Android | `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png` | 192, 512 |
| Web App Manifest | `/manifest.json` (= `/manifest.webmanifest`) | — |

Icons upload ke waqt admin ke browser mein **usi original logo** se banti hain: poora logo square mein fit hota hai, crop/stretch/recolour nahi hota.

- **Poora logo, har shape mein:** square, wide (chaurra) ya tall (lamba) — PNG, JPG, WebP sab. Sidebar, login, CRM Logo settings, report aur client order page par logo ka box logo ki apni shape le leta hai (circle, white box ya crop nahi).
- **iPhone / Android masks:** iPhone icon ke kone gol karta hai aur Android maskable icon ko circle mein kaat-ta hai. Icons is hisaab se banti hain ke logo ka koi hissa (kone bhi) na kate.
- **Khaali jagah:** wide ya tall logo ke ird-gird ki jagah logo ke apne kinaron (edges) ke rang se bharti hai, white box nahi. Transparent logo favicon aur PWA 192/512 icon mein transparent hi rehta hai. iPhone icon transparent nahi ho sakta (iOS use black kar deta hai), is liye sirf transparent logo ke peeche iPhone/maskable icon mein saada white (logo khud white ho to black) lagta hai.
- **Purane icons:** jo icons is update se pehle bane the (white box wale), deploy ke baad Admin ke CRM kholte hi khud dobara ban jate hain (`ICON_STYLE` in `brand.js`).

Logo aur icons database mein save hote hain (Supabase/SQLite, table `brand_assets` + setting `macrm_logo`), is liye Render redeploy ke baad bhi rehte hain.

## Cache busting

- Har logo ka apna version hota hai (logo ka SHA-256, 12 characters). Server har page ke `<head>` mein icons aur manifest ke links `?v=<version>` ke saath likhta hai.
- Jis URL mein current version ho, woh 1 saal cache hota hai (`immutable`). Naya logo aane par URL badal jata hai, is liye purani file kabhi atakti nahi.
- Jis URL mein version na ho ya purana version ho (jaise `/apple-touch-icon.png`), woh har baar revalidate hota hai (`no-cache` + ETag) aur hamesha current logo deta hai.
- HTML page hamesha revalidate hota hai, is liye naye links foran pohanch jate hain. Logo badalne par jo page khula ho, us ke favicon/manifest links bhi page reload kiye baghair badal jate hain.

## iPhone Safari — zaroori baat

Safari **Add to Home Screen** ke waqt icon ki ek copy bana leta hai. iOS pehle se Home Screen par lage icon ko baad mein khud update **nahi** karta, aur website ki taraf se isay majboor karne ka koi tareeqa nahi hai.

- **Nayi** "Add to Home Screen" par hamesha naya logo aata hai.
- **Purane** icon ke liye: icon par long-press → *Remove Bookmark / Delete* → Safari mein CRM kholein → Share (⬆️) → *Add to Home Screen*. Agar phir bhi purana icon dikhe to Safari ki saari tabs band karke dobara try karein.
- Home Screen app ki storage Safari se alag hoti hai, is liye icon se pehli dafa kholne par ek baar login karna padega.

Yahi hidayat CRM Logo card mein bhi likhi hui hai.

## Purana logo (is update se pehle wala)

Agar logo pehle se save tha to us ke icon sizes abhi bane hue nahi. Jab tak nahi bante, server icons ki jagah original logo deta hai, sirf "M" letter kabhi nahi. Admin agli dafa CRM kholega to us ka browser saari sizes khud bana ke save kar dega. Kuch karna nahi padta.

## Files

- `brand.js`: server module (icons, favicon.ico, manifest, head tags, cache headers, admin API)
- `brand-default/`: default "MA" icons, jab koi logo upload na ho
- `server.js`: `/`, `/index.html` aur `/report` pages brand tags ke saath render hote hain, aur brand routes register hote hain
- `auth.js`: `/api/brand/logo` aur `/api/brand/icons` sirf Owner/Admin ke liye
- `public/index.html`: upload par icons banana, `<head>` links update karna, CRM Logo card par status aur iPhone hidayat
- `tests/brand.test.js`: unit tests (`node --test tests/brand.test.js`)

API: `GET /api/brand` (logged-in user), `POST /api/brand/logo` `{logo, icons}` ya `{logo:null}` remove karne ke liye (admin), `POST /api/brand/icons` `{version, icons}` (admin).
