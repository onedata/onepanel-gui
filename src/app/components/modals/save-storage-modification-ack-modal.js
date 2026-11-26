/**
 * A modal that allows accept or cancel storage options modification.
 *
 * @author Michał Borzęcki, Jakub Liput
 * @copyright (C) 2023 ACK CYFRONET AGH
 * @copyright (C) 2026 Onedata (onedata.org)
 * @license This software is released under the MIT license cited in 'LICENSE.txt'.
 */

import Component from '@ember/component';
import I18n from 'onedata-gui-common/mixins/i18n';
import { inject as service } from '@ember/service';
import { computed } from '@ember/object';
import { reads } from '@ember/object/computed';
import { resolve } from 'rsvp';
import safeExec from 'onedata-gui-common/utils/safe-method-execution';

/**
 * @typedef {Object} SaveStorageModificationAckModalOptions
 * @property {Array<SaveStorageModificationAction.WarningType>} warnings
 */

export default Component.extend(I18n, {
  tagName: '',

  i18n: service(),

  /**
   * @override
   */
  i18nPrefix: 'components.modals.saveStorageModificationAckModal',

  /**
   * @virtual
   * @type {String}
   */
  modalId: undefined,

  /**
   * @virtual
   * @type {SaveStorageModificationAckModalOptions}
   */
  modalOptions: undefined,

  /**
   * @type {boolean}
   */
  isSubmitting: false,

  /**
   * @type {boolean}
   */
  isCheckboxChecked: false,

  /**
   * @type {ComputedProperty<SaveStorageModificationAckModalOptions['warnings']>}
   */
  warnings: reads('modalOptions.warnings'),

  /**
   * @type {ComputedProperty<Array<SafeString>>}
   */
  warningTexts: computed('warnings', function warningTexts() {
    return [...this.warnings].sort().map((warningType) =>
      this.t(`warnings.${warningType}`, {
        properties: this.notRuntimeMutablePropertiesText,
      })
    );
  }),

  /**
   * @type {ComputedProperty<string>}
   */
  notRuntimeMutablePropertiesText: computed(
    'modalOptions.{storageType,notRuntimeMutableProperties}',
    function notRuntimeMutablePropertiesText() {
      const { storageType, notRuntimeMutableProperties } = this.modalOptions;
      return (notRuntimeMutableProperties ?? []).map((propertyName) => {
        const componentPrefix = 'components.clusterStorageAddForm';
        const sections = [storageType, 'basic', 'luma'];
        let label;
        for (const section of sections) {
          label = this.t(
            `${componentPrefix}.fields.${section}.${propertyName}.label`, {}, {
              defaultValue: null,
              usePrefix: false,
            }
          );
          if (label) {
            return String(label);
          }
        }
        return propertyName;
      }).join(', ');
    }
  ),

  actions: {
    submit(submitCallback) {
      this.set('isSubmitting', true);
      return resolve(submitCallback())
        .finally(() => safeExec(this, () => this.set('isSubmitting', false)));
    },
  },
});
