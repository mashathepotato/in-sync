# In Sync

**Track your cycle and spot patterns in how you feel.**

In Sync is a solo hackathon project by Masha. The original Cycle & Self tracker recorded period dates and daily wellbeing scores. The hackathon app brings that flow to iPhone with a pink theme, four daily check-in signals, and an energy chart that shows the entries behind each observation.

- See today’s cycle day and rate Mood, Energy, Productivity, and Social.
- Explore energy by cycle day and tap **Show me why** to see the check-ins behind the comparison.
- Review cycle history and go back to a past check-in.
- Start with clearly labeled fictional data. Check-ins stay on the device.

- Log food on the **Food** tab: calories and macros against daily targets, with AI meal photo estimates from the OpenAI API.

## Run the iPhone development preview

Use Node.js 24 and the latest [Expo Go for iPhone](https://apps.apple.com/app/expo-go/id982107779).

```sh
cd mobile
npm ci
npx expo login
npm start
```

Sign in to the same Expo account in Expo Go. Put the Mac and iPhone on the same Wi-Fi and scan the terminal QR code with the iPhone camera. This loads the React Native app inside Expo Go. A standalone iOS install requires its own signed build.

## Enable meal photo estimates

Copy `mobile/.env.example` to `mobile/.env.local` and add your OpenAI key. Never commit that file. Restart Expo after changing it.

## Phone-sized preview in the browser

```sh
cd mobile
npx expo start --web --port 8090
```

Open http://localhost:8090 and switch the browser to a phone-sized view.

## Browser design preview

Open `phone-preview/index.html` for the approved design reference. The iPhone implementation is in `mobile/`.
