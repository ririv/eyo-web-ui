<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import LicenseText from './LicenseText.svelte';
  import { splitLicenseText } from './licenseTextChunks';

  async function readNotices() {
    // Electron 以 file: 加载应用，交由宿主读取固定的包内文件。
    if (location.protocol === 'file:') {
      if (!window.codexBridge?.readThirdPartyNotices) throw new Error('缺少许可读取接口');
      return window.codexBridge.readThirdPartyNotices();
    }
    const response = await fetch('./THIRD_PARTY_NOTICES.txt');
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/plain')) {
      throw new Error('无法读取第三方许可文件');
    }
    return response.text();
  }
  const notices = readNotices().then(splitLicenseText);
</script>

{#await notices}
  <p role="status" class="text-sm text-text-tertiary">{m.about_notices_loading()}</p>
{:then chunks}
  <LicenseText {chunks} />
{:catch}
  <p role="alert" class="text-sm text-danger">{m.about_notices_failed()}</p>
{/await}
