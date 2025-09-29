const express = require('express');
const admin = require('firebase-admin');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

const firebaseConfig = JSON.parse(process.env.FIREBASE_KEY_JSON);
admin.initializeApp({
  credential: admin.credential.cert(firebaseConfig),
});

app.post('/send', async (req, res) => {
  try {
    const message = req.body;
    const response = await admin.messaging().send(message);
    res.status(200).send({ success: true, response });
  } catch (err) {
    res.status(500).send({ success: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`FCM Proxy running on port ${PORT}`));
