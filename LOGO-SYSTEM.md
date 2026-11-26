# MA CRM — Central Logo System

Ek hi logo, har jagah. Admin Panel → Team/Settings → **CRM Logo** se upload karein — baaqi sab khud update hota hai. Koi HTML/CSS edit ya dobara deploy nahi chahiye.

## Kya kya update hota hai

| Jagah | URL | Size |
|---|---|---|
| Sidebar, login screen, settings preview, monthly report | `/brand/logo?v=…` | original file, shape ke andar fit |
| Browser tab favicon | `/favicon.ico`, `/favicon-32.png` | 32×32 |
| iPhone/iPad "Add to Home Screen" | `/apple-touch-icon.png` | 180×180 |
| PWA / Android | `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png` | 192, 512 |
| Web App Manifest | `/manifest.json` (= `/manifest.webmanifest`) | — |

## Shapes (fixed — logo upload se nahi badalti)

| Jagah | Shape |
|---|---|
| Sidebar (dashboard), CRM Logo settings preview, monthly report, client order page | Rounded square (original size) |
| Login / Sign-in page | Circle (original 84px ring, border aur glow ke saath) |
| iPhone Home Screen icon, PWA icons | Rounded square (iOS khud kone gol karta hai) |

Upload ki hui image in shapes ke **andar** fit hoti hai. **Default: poori image dikhti hai** (contain — apni aspect ratio mein, koi hissa nahi katta, rounded corners aur circle ke andar bhi). Khaali jagah image ke apne kinaron ke rang se bharti hai. Zoom karke shape poori bharni ho to Adjust / Crop mein **Fill**. Shape kabhi image ke hisaab se nahi badalti (`overflow: hidden`).

## Adjust / Crop

Logo upload karne par pehle **Logo Adjust / Crop** window khulti hai. Teen alag previews: Dashboard / Sidebar (rounded square), Login Page (circle), iPhone App Icon (rounded square). Har ek mein:

- Drag karke image move karein (mobile par ungli se), slider / mouse scroll / pinch se zoom in-out.
- ↑ ↓ ← → buttons, **Poora dikhao** (default — poori image shape ke andar), **Fill** (shape poori bhar do, kinare katenge), **Center**, **Sab par** (yehi setting baqi dono shapes par).
- **Khaali jagah ka rang:** zoom out karne par image ke bahar ki jagah ka rang (Auto = image ke kinaron ka rang, White, Black, Transparent ya apna rang). iPhone icon transparent nahi ho sakta, wahan hamesha solid rang lagta hai.

**Save** dabane par hi logo save hota hai (Cancel = kuch nahi badalta). Baad mein dobara adjust karne ke liye: CRM Logo card → **✂️ Adjust / Crop**. Original uploaded file kabhi nahi badalti; sirf zoom/position settings save hoti hain (setting `macrm_logo_crop`), aur favicon / iPhone / PWA icons inhi settings se dobara bante hain.

Purana logo (jis ki crop settings save nahi): har shape mein poori image dikhti hai. Admin ke CRM kholte hi us ke icons isi hisaab se khud dobara ban jate hain (`ICON_STYLE = '4'` in `brand.js`).

Logo, crop settings aur icons database mein save hote hain (Supabase/SQLite, table `brand_assets` + settings `macrm_logo`, `macrm_logo_crop`), is liye Render redeploy ke baad bhi rehte hain.

## Cache busting

- Har logo ka apna version hota hai (logo + crop settings ka SHA-256, 12 characters) — crop badalne par bhi naya version. Server har page ke `<head>` mein icons aur manifest ke links `?v=<version>` ke saath likhta hai.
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
- `auth.js`: `/api/brand/logo` (aur `/api/brand/logo/crop`) aur `/api/brand/icons` sirf Owner/Admin ke liye
- `public/index.html`: Adjust / Crop window, shapes ke andar image fit karna, upload par icons banana, `<head>` links update karna, CRM Logo card par status aur iPhone hidayat
- `tests/brand.test.js`: unit tests (`node --test tests/brand.test.js`)

API: `GET /api/brand` (logged-in user, `crop` bhi deta hai), `POST /api/brand/logo` `{logo, icons, crop}` ya `{logo:null}` remove karne ke liye (admin), `POST /api/brand/logo/crop` `{version, crop, icons}` sirf zoom/position badalne ke liye (admin), `POST /api/brand/icons` `{version, icons}` (admin).
