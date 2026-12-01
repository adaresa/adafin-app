# Security

Adafin is in early development. Only the latest version on the `main` branch gets fixes.

## Reporting a problem

Email **kasper@adafin.app** with what is affected, how to reproduce it and what an attacker
could do with it. Please do not open a public issue for a security problem.

## Scope

Adafin trusts the Jellyfin server you sign in to, and the services that server or you connect
it to (such as Seerr): they already hold your sign-in. A problem that needs an attacker to run
one of those servers is out of scope, unless it reaches beyond that server, for example code
running on the phone or access to another server or account.

Problems in Jellyfin itself go to the [Jellyfin project](https://github.com/jellyfin/jellyfin/security).
Problems in code that came from Streamyfin and still exists there can also go to
[Streamyfin's security policy](https://github.com/streamyfin/streamyfin/security/policy).
