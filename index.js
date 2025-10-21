const express = require('express');
const admin = require('firebase-admin');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// Initialize Firebase Admin
const firebaseConfig = JSON.parse(process.env.FIREBASE_KEY_JSON);
admin.initializeApp({
  credential: admin.credential.cert(firebaseConfig),
  databaseURL: process.env.DATABASE_URL || 'https://solar-e1840-default-rtdb.asia-southeast1.firebasedatabase.app'
});

const db = admin.database();

// Health check endpoint (prevents Render from sleeping)
app.get('/', (req, res) => {
  res.status(200).send({ 
    status: 'ok', 
    service: 'FCM Notification Proxy',
    timestamp: new Date().toISOString()
  });
});

// Keep-alive endpoint
app.get('/ping', (req, res) => {
  res.status(200).send({ alive: true, timestamp: Date.now() });
});

// Send notification endpoint
app.post('/send', async (req, res) => {
  try {
    const { systemId, notification } = req.body;
    
    if (!systemId || !notification) {
      return res.status(400).send({ 
        success: false, 
        error: 'Missing systemId or notification' 
      });
    }

    const { title, body } = notification;
    
    if (!title || !body) {
      return res.status(400).send({ 
        success: false, 
        error: 'Missing title or body in notification' 
      });
    }

    console.log(`📨 Notification request for system: ${systemId}`);
    console.log(`   Title: ${title}`);
    console.log(`   Body: ${body}`);

    // Get all users who have access to this system
    const usersSnapshot = await db.ref('users').once('value');
    const users = usersSnapshot.val();
    
    if (!users) {
      console.log('⚠️  No users found in database');
      return res.status(200).send({ 
        success: true, 
        message: 'No users to notify',
        sentCount: 0 
      });
    }

    let sentCount = 0;
    let errorCount = 0;
    const errors = [];

    // Send notification to each user with FCM token
    for (const [userId, userData] of Object.entries(users)) {
      try {
        // Check if user has access to this system
        const userSystems = userData.systems || {};
        if (!userSystems[systemId]) {
          continue; // Skip users without access to this system
        }

        const fcmToken = userData.fcmToken;
        
        if (!fcmToken) {
          console.log(`⚠️  User ${userId} has no FCM token`);
          continue;
        }

        // Send FCM notification
        const message = {
          notification: {
            title: title,
            body: body,
          },
          token: fcmToken,
          android: {
            priority: 'high',
            notification: {
              channelId: 'high_importance_channel',
              priority: 'high',
              sound: 'default',
            },
          },
        };

        await admin.messaging().send(message);
        console.log(`✅ Sent to user: ${userId}`);
        sentCount++;

        // Save notification to user's database
        const notificationData = {
          message: `${title} | ${body}`,
          timestamp: Date.now(),
          type: 'info',
          systemId: systemId,
        };

        await db.ref(`users/${userId}/notifications`).push(notificationData);
        console.log(`💾 Saved to database for user: ${userId}`);

      } catch (userError) {
        console.error(`❌ Error for user ${userId}:`, userError.message);
        errorCount++;
        errors.push({ userId, error: userError.message });
      }
    }

    console.log(`📊 Summary: ${sentCount} sent, ${errorCount} errors`);

    res.status(200).send({ 
      success: true, 
      sentCount,
      errorCount,
      errors: errors.length > 0 ? errors : undefined
    });

  } catch (err) {
    console.error('❌ Server error:', err.message);
    res.status(500).send({ 
      success: false, 
      error: err.message 
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 FCM Proxy running on port ${PORT}`);
  console.log(`📡 Health check: http://localhost:${PORT}/`);
  console.log(`🔔 Send endpoint: http://localhost:${PORT}/send`);
});
