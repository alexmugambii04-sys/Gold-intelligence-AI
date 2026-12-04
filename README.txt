GOLD INTELLIGENCE AI - SETUP (no coding needed)

1. Free keys (2 minutes each, no card):
   - Twelve Data: twelvedata.com -> sign up -> copy API key (gold price data)
   - Google AI Studio: aistudio.google.com -> "Get API key" (the AI)
2. Go to app.netlify.com, sign up free, then connect this project
   (easiest: put the folder in a free GitHub repo and choose "Import from Git";
   dragging the folder onto Netlify also works but functions may not build).
3. In Netlify: Site configuration > Environment variables. Add
   TWELVEDATA_KEY and GEMINI_KEY (see .env.example). Then Deploys > Trigger deploy.
4. Open your site address.

Free-tier limits apply. Keys stay on the server and never reach the browser.
If the AI model name stops working, set GEMINI_MODEL to a current free model.
