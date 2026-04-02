const Entity = require('../models/entity');
const { decryptWifi } = require('../utils/wifiCrypto');

exports.getWifiCredentials = async (entityId) => {
  try {
    const entity = await Entity.findById(entityId).select('+wifi.ssid +wifi.password');

    if (!entity?.wifi?.ssid || !entity.wifi.password) {
      return null;
    }

    return {
      ssid: entity.wifi.ssid,
      password: decryptWifi(entity.wifi.password),
    };
  } catch (error) {
    console.error(`Error in getWifiCredentials for entity ${entityId}:`, error.message);
    return null;
  }
};
