/**
 * Saves storage modified options. Shows acknowledge modal, if some fields are
 * somehow dangerous to modify.
 *
 * @author Michał Borzęcki, Jakub Liput
 * @copyright (C) 2023 ACK CYFRONET AGH
 * @copyright (C) 2026 Onedata (onedata.org)
 * @license This software is released under the MIT license cited in 'LICENSE.txt'.
 */

import Action from 'onedata-gui-common/utils/action';
import ActionResult from 'onedata-gui-common/utils/action-result';
import { set } from '@ember/object';
import { reads } from '@ember/object/computed';
import { inject as service } from '@ember/service';
import { resolve } from 'rsvp';

/**
 * @typedef {Object} SaveStorageModificationActionContext
 * @param {string} storageId
 * @param {Record<string, unknown>} modifiedStorageOptions
 */

const WarningType = Object.freeze({
  Qos: 'qos',
  NotRuntimeMutable: 'notRuntimeMutable',
});

const commonRuntimeMutableProperties = [
  'timeout',
  'lumaFeed',
  'lumaFeedUrl',
  'lumaFeedApiKey',
  'qosParameters',
];

// Properties marked with `x-onedata-runtime-mutable` in onepanel-swagger.
const runtimeMutablePropertiesPerType = {
  posix: ['rootUid', 'rootGid'],
  s3: [
    'accessKey',
    'secretKey',
    'signatureVersion',
    'verifyServerCertificate',
    'fileMode',
    'dirMode',
  ],
  ceph: ['username', 'key'],
  cephrados: ['username', 'key'],
  swift: [
    'username',
    'password',
    'projectName',
    'userDomainName',
    'projectDomainName',
  ],
  glusterfs: ['transport', 'xlatorOptions', 'uid', 'gid'],
  nulldevice: [
    'latencyMin',
    'latencyMax',
    'timeoutProbability',
    'filter',
    'uid',
    'gid',
  ],
  webdav: [
    'verifyServerCertificate',
    'authorizationHeader',
    'rangeWriteSupport',
    'connectionPoolSize',
    'maximumUploadSize',
    'fileMode',
    'dirMode',
    'credentialsType',
    'credentials',
    'oauth2IdP',
    'onedataAccessToken',
  ],
  http: [
    'verifyServerCertificate',
    'authorizationHeader',
    'connectionPoolSize',
    'maxRequestsPerSession',
    'emulateRangeRead',
    'maxEmulatedRangeReadFileSize',
    'fileMode',
    'credentialsType',
    'credentials',
    'oauth2IdP',
    'onedataAccessToken',
  ],
  nfs: [
    'connectionPoolSize',
    'dirCache',
    'readAhead',
    'autoReconnect',
    'uid',
    'gid',
  ],
  xrootd: ['fileModeMask', 'dirModeMask', 'credentialsType', 'credentials'],
};

export default Action.extend({
  modalManager: service(),
  storageManager: service(),
  globalNotify: service(),

  /**
   * @override
   */
  i18nPrefix: 'utils.storageActions.saveStorageModificationAction',

  /**
   * @virtual
   * @type {SaveStorageModificationActionContext}
   */
  context: undefined,

  /**
   * @override
   */
  className: 'save-storage-modification-action-trigger',

  /**
   * @private
   * @type {ComputedProperty<SaveStorageModificationActionContext['storageId']>}
   */
  storageId: reads('context.storageId'),

  /**
   * @private
   * @type {ComputedProperty<SaveStorageModificationActionContext['modifiedStorageOptions']>}
   */
  modifiedStorageOptions: reads('context.modifiedStorageOptions'),

  /**
   * @override
   */
  async onExecute() {
    const result = ActionResult.create();
    const storageBeforeModification = await this.getStorage();
    const { modifiedStorageOptions } = this;
    const warningsToShowBeforeSaving =
      this.getWarningsToShowBeforeSaving(storageBeforeModification);
    const notRuntimeMutableProperties =
      this.getNotRuntimeMutableProperties(storageBeforeModification);
    if (notRuntimeMutableProperties.length) {
      warningsToShowBeforeSaving.push(WarningType.NotRuntimeMutable);
    }

    const changedStorageOptions = Object.keys(modifiedStorageOptions);
    // Do real persistence only if there is sth to save.
    if (changedStorageOptions.length) {
      // We need to show warnings before saving.
      await this.modalManager
        .show('save-storage-modification-ack-modal', {
          warnings: warningsToShowBeforeSaving,
          storageType: storageBeforeModification?.type,
          notRuntimeMutableProperties,
          onSubmit: () =>
            result.interceptPromise(this.saveStorageModification()),
        }).hiddenPromise;
    } else {
      // Nothing to save. We can say that everything is saved.
      await result.interceptPromise(resolve({ verificationPassed: null }));
    }

    result.cancelIfPending();

    if (result.status === 'done') {
      set(result, 'result', {
        storageBeforeModification,
        storageAfterModification: await this.getStorage(),
        verificationPassed: result.result.verificationPassed,
      });

      if (result.result.verificationPassed === false) {
        this.globalNotify.error(this.t('warningStorageCheckFailed', {
          name: storageBeforeModification.name,
        }));
      }
    }

    return result;
  },

  /**
   * @private
   * @returns {Promise<{ verificationPassed: boolean | null }>}
   */
  async saveStorageModification() {
    return await this.storageManager.modifyStorage(
      this.storageId,
      this.modifiedStorageOptions
    );
  },

  /**
   * @private
   * @returns {Promise<ClusterStorage>}
   */
  async getStorage() {
    return (await this.storageManager.getStorageDetails(this.storageId)).content;
  },

  /**
   * @private
   * @param {ClusterStorage} storageBeforeModification
   * @returns {Array<WarningType>}
   */
  getWarningsToShowBeforeSaving(storageBeforeModification) {
    const warnings = new Set();

    if (this.modifiedStorageOptions.qosParameters) {
      Object.keys(storageBeforeModification?.qosParameters ?? {})
        .forEach((qosParamName) => {
          if (
            this.modifiedStorageOptions.qosParameters[qosParamName] !==
            storageBeforeModification.qosParameters[qosParamName]
          ) {
            warnings.add(WarningType.Qos);
          }
        });
    }

    return [...warnings];
  },

  /**
   * Note: Warning.NotRuntimeMutable is added in separate method, due to additional data
   * it brings.
   * @private
   * @param {ClusterStorage} storageBeforeModification
   * @returns {Array<string>}
   */
  getNotRuntimeMutableProperties(storageBeforeModification) {
    const runtimeMutableProperties = new Set([
      ...commonRuntimeMutableProperties,
      ...(runtimeMutablePropertiesPerType[storageBeforeModification?.type] ?? []),
    ]);
    return Object.keys(this.modifiedStorageOptions)
      .filter((propertyName) => !runtimeMutableProperties.has(propertyName));
  },
});
