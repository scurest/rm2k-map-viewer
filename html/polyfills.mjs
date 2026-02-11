// Polyfills
if (!Blob.prototype.bytes) {
  Blob.prototype.bytes = async function () {
    return new Uint8Array(await this.arrayBuffer());
  };
}
