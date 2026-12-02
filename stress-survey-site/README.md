# Student Stress Survey: website setup guide

The site is plain HTML, CSS and JavaScript, so there's nothing to install and no server to run.
It has three parts, and all of them are free:

| Part | What it does | Where it lives |
|---|---|---|
| The website (this folder) | Shows the survey, classifies each student, runs every statistical analysis in the visitor's browser | GitHub Pages (a free public web address) |
| The database | Stores one row per submitted survey | A Google Sheet that you own |
| The connector (`google-apps-script/Code.gs`) | Receives each submission, checks it, adds it to the Sheet, and gives the data back to the website | Apps Script, which is built into the Google Sheet |

Setup takes about 25 minutes. The site starts with **no data**: every result appears automatically as real responses come in.

---

## Part 1: Create the database (Google Sheet + Apps Script)

1. Go to **sheets.google.com** and create a **Blank spreadsheet**. Name it something like *Stress Survey Responses*.
   > Use a **personal Gmail account**. University Google accounts often block the "Anyone" setting that step 6 needs.
2. In the Sheet's menu, click **Extensions → Apps Script**. A code editor opens in a new tab.
3. Delete everything in the editor (`function myFunction() {}`). Open `google-apps-script/Code.gs` from this folder in any text editor, copy all of it, and paste it into the Apps Script editor.
4. Click the 💾 **Save** icon. If you like, rename the project at the top (e.g. *Stress Survey API*).
5. Grant permission once. In the toolbar's function dropdown, choose **setup**, then click **▶ Run**.
   - Click **Review permissions** and choose your Google account.
   - Google will say *"Google hasn't verified this app"*. That's normal for your own scripts. Click **Advanced → Go to … (unsafe) → Allow**.
   - Switch back to the Sheet: a tab called **Responses**, with a header row, now exists.
6. Publish it as a web app. Click **Deploy → New deployment**.
   - Click the ⚙ gear next to *Select type* and choose **Web app**.
   - Description: `v1`
   - **Execute as: Me**
   - **Who has access: Anyone** *(this is required, because students won't be signed in as you)*
   - Click **Deploy**, then **copy the Web app URL**. It looks like `https://script.google.com/macros/s/AKfy…/exec`.
7. Test it. Paste the URL into a browser tab and add `?action=list` to the end. You should see:
   `{"ok":true,"count":0,"rows":[]}`

## Part 2: Connect the website to the database

8. Open `js/config.js` in a plain-text editor: VS Code, Notepad, or TextEdit with *Format → Make Plain Text*.
9. Paste your Web app URL between the quotes:
   ```js
   SCRIPT_URL: "https://script.google.com/macros/s/AKfy…/exec",
   ```
   You can also change `TITLE` and `SUBTITLE` (for example, add your course and group name). Save the file.
10. *(Optional local check.)* Double-click `index.html`. The yellow "Setup needed" banner should be gone.

## Part 3: Put the website online (GitHub Pages)

11. Create a free account at **github.com**.
12. Click **+ → New repository**.
    - Name: e.g. `stress-survey`. This becomes part of the web address.
    - Visibility: **Public**.
    - Leave "Add a README" **unticked**, then click **Create repository**.
13. On the new, empty repository page, click **"uploading an existing file"**. Open the website folder on your computer, select **everything inside it** (`index.html`, `css`, `js`, `vendor`, `google-apps-script`, `README.md`) and drag it all onto the page. Wait for the uploads to finish, then click **Commit changes**.
    > `index.html` must be at the top level of the repository, not inside another folder.
14. Go to **Settings → Pages** in the left sidebar.
    - Under *Build and deployment*, set Source to **Deploy from a branch**, Branch to **main**, and folder to **/ (root)**.
    - Click **Save**.
15. Wait 1–2 minutes and refresh the Pages settings page. Your address appears at the top:
    **`https://<your-username>.github.io/stress-survey/`**

**Alternative to Part 3:** go to **app.netlify.com/drop** and drag the whole folder onto the page. You get a link instantly. Create a free Netlify account so the site isn't deleted after an hour.

## Part 4: Test, clean up, and share

16. Open your public link, fill in the survey and submit. Check that:
    - your result (Under Stress / Stress-Free) appears straight away,
    - a new row appears in the Google Sheet's **Responses** tab, and
    - **Results & Analysis** says "1 valid response".
17. **Delete your test row(s)** from the Google Sheet so they don't end up in your real dataset. Delete the whole row, not just the cell contents.
18. Share the link with classmates (group chat, email, Canvas). Chrome can make a QR code for the page from its share menu, which is handy for posters and slides.

---

## Using it for the report

- **Results & Analysis** has one tab per research question (RQ1–RQ6), with the tables, test results, interpretation, and "why this method / how it was applied" notes. Each page updates on every visit and shows how many more responses each analysis still needs.
- Hover over any chart and click the 📷 **camera icon** to download it as a high-resolution PNG.
- **Dataset → Download CSV** gives you the cleaned dataset. The Google Sheet is the master copy.
- **Method & Criteria** has the questionnaire, the codebook, and the classification rule, written up so you can reuse the wording.
- The minimum sample sizes are:
  - RQ1 needs 5 responses.
  - RQ3 needs 12.
  - RQ2 and RQ4 need at least 2 departments with 3+ responses each.
  - More data gives more reliable results. Aim for 30+ overall and 10+ per department.

## Making changes later

- **Website files:** in your GitHub repository, open the file, click the ✏️ pencil, edit it, then click **Commit changes**. The live site updates in about a minute; press Ctrl+F5 / Cmd+Shift+R to see it.
- **`Code.gs`:** after editing it in Apps Script, go to **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same. Saving alone does *not* update the live version.
- **Departments or answer ranges:** change them in **both** `js/questionnaire.js` and `google-apps-script/Code.gs`. The server rejects anything it doesn't recognise.

## Troubleshooting

| What you see | Fix |
|---|---|
| Yellow "Setup needed" banner on the live site | `js/config.js` on GitHub still has an empty `SCRIPT_URL`. Edit it there. |
| "Could not load responses" / "could not be saved" | Make sure the deployment uses **Who has access: Anyone**, and that the URL ends in `/exec` (not `/dev`). With a university Google account, redo Part 1 with a personal Gmail account. |
| A change to `Code.gs` has no effect | Deploy a **New version** (see above). |
| The live site still shows old content | Hard refresh (Ctrl+F5 / Cmd+Shift+R), or wait a minute for GitHub Pages. |
| GitHub Pages shows a 404 | Check that `index.html` is at the top level of the repository and that Pages uses `main` and `/ (root)`. |

## Good to know

- **Privacy:** no names or emails are collected. Each row has only a random ID, a timestamp, the department, and the answers. The data link is readable by anyone who has the Apps Script URL, which is fine for anonymous data, but don't add identifying questions.
- **Duplicates:** the link is public, so someone could submit twice. The site asks people to submit only once, and every submission has a timestamp so you can spot duplicates. Mention this as a limitation in the report (it's already in RQ6).
- **Accuracy:** the statistics were checked against R 4.3 and give the same results. Distributions come from jStat; charts use Plotly. Both libraries are included in `vendor/`, so the site needs no outside services except your Google Sheet.

## Files

```
index.html                    page structure
css/style.css                 look and layout
js/config.js                  ← your Apps Script URL and site title
js/questionnaire.js           the 10 questions, departments, Stress Index and classification rule
js/stats.js                   statistical methods (t, ANOVA, Welch, Brown–Forsythe, Shapiro–Wilk,
                              Kruskal–Wallis, Tukey, χ², correlation, linear & logistic regression)
js/analysis.js                answers RQ1–RQ6, conclusions, limitations
js/charts.js                  all charts
js/app.js                     survey form, saving, results pages, dataset, method page
google-apps-script/Code.gs    the backend you paste into Google Apps Script
vendor/                       jStat and Plotly (with their licences)
```
