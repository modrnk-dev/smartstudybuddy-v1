const { app } = require('./server');

const port = process.env.PORT || 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`SmartStudyBuddy running on port ${port}`);
});
