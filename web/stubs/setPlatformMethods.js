import UIManager from "react-native-web/dist/exports/UIManager";

/**
 * react-native-web's own, without `setNativeProps`: there it does nothing, and
 * Reanimated calls it when it exists instead of changing the element, so no
 * animated style moved after the first draw.
 */
export default function setPlatformMethods(node) {
  if (node == null) return;
  node.measure = (callback) => UIManager.measure(node, callback);
  node.measureLayout = (relativeTo, onSuccess, onFail) =>
    UIManager.measureLayout(node, relativeTo, onFail, onSuccess);
  node.measureInWindow = (callback) =>
    UIManager.measureInWindow(node, callback);
}
