# Security

This is a static research dashboard with no server, accounts, uploads or user data. It reads only its own bundled files.

If you find a security problem (for example in a dependency or in how data files are verified), open a private security advisory on the repository rather than a public issue.

The data pipeline downloads only from allow-listed NHS hosts over HTTPS, limits file size and type, and verifies checksums. It does not run code from data files.
