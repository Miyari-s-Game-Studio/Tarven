<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/0e96d8d8-bb82-4a64-a019-3f69b925d4b1

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the following in [.env.local](.env.local):
   - `OPENROUTER_API_KEY=your_openrouter_api_key`
   - `DIALOGUE_SCALE_POLICY=你的对话尺度政策（可选，不填会使用默认保守策略）`
3. Run the app:
   `npm run dev`
