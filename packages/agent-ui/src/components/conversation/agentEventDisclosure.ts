import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';

export function agentEventDefaultsExpanded(item: ChatRenderItem): boolean {
  switch (item.type) {
    case ChatRenderItemType.ImageView:
    case ChatRenderItemType.ImageGeneration:
      return true;
    case ChatRenderItemType.ClientToolCall:
      return item.data.imageUrls.length > 0;
    default:
      return false;
  }
}
