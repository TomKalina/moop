# Attribution

MOOP stands on community interoperability work. With thanks:

- **PulseLoop for Android** (github.com/foureight84/PulseLoopAndroid, CC BY 4.0, © the PulseLoop authors): the frame layout, the
  history commands and decoders in `src/crp/protocol.ts` follow its `CRPProtocol.kt` and `CRPDecoder.kt`, and the test vectors in
  `src/crp/protocol.test.mjs` are its hardware captures of a Colmi R11 ring.
- **Gadgetbridge** and its contributors: for showing how this is done in the open, and for the notes on MoYoung devices.
- **NOOP** (github.com/ryanbr/noop): the model for what an offline, account-free companion app and its documentation look like.
  No NOOP code is used.
- **Lucide** (lucide.dev, ISC licence, © Lucide Icons and Contributors): the line icons in `src/ui/icons.tsx`.
- **react-native-ble-manager**, **react-native-svg**, **Expo**: the libraries the app is built on (their own licences apply).

The rest of the protocol (`src/crp/extra.ts`, `docs/PROTOCOL.md`) was worked out from how the vendor's Android app talks to a band
its owner bought, for the sole purpose of interoperability. MOOP contains no code, firmware, keys, logos or other assets of
MoYoung or of any seller.
