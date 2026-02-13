const Entity = require('../models/entity');
const { decryptWifi } = require('../utils/wifiCrypto');

exports.getWifiCredentials = async (entityId) => {
  const entity = await Entity.findById(entityId).select('+wifi.password');

  if (!entity?.wifi?.ssid || !entity?.wifi?.password) return null;

  return {
    ssid: entity.wifi.ssid,
    password: decryptWifi(entity.wifi.password),
  };
};
