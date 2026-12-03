// What the flow test server recorded for the film, read from the machine running Maestro.
// STEP=reset marks the film unplayed; STEP=check puts its resume point, in seconds, in
// output.positionSeconds.
var AUTH =
  'MediaBrowser Client="Adafin flows check", Device="Maestro", DeviceId="adafin-flows-maestro", Version="1.0"';

function signIn() {
  var response = http.post(`${HOST_SERVER_URL}/Users/AuthenticateByName`, {
    headers: { "Content-Type": "application/json", Authorization: AUTH },
    body: JSON.stringify({ Username: USERNAME, Pw: PASSWORD }),
  });
  if (!response.ok)
    throw new Error(`Sign-in to the flow server: ${response.status}`);
  return json(response.body).AccessToken;
}

function call(method, path, token) {
  var options = {
    method: method,
    headers: { Authorization: `${AUTH}, Token="${token}"` },
  };
  // Maestro's HTTP client refuses a POST without a body.
  if (method === "POST") options.body = "";
  var response = http.request(HOST_SERVER_URL + path, options);
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response;
}

function resumeSeconds(token) {
  var path = `/UserItems/${MOVIE_ID}/UserData?userId=${USER_ID}`;
  return (
    (json(call("GET", path, token).body).PlaybackPositionTicks || 0) / 10000000
  );
}

var token = signIn();
try {
  if (STEP === "reset") {
    call("DELETE", `/UserPlayedItems/${MOVIE_ID}?userId=${USER_ID}`, token);
  } else {
    output.positionSeconds = resumeSeconds(token);
    console.log(`Resume point on the server: ${output.positionSeconds} s`);
  }
} finally {
  call("POST", "/Sessions/Logout", token);
}
