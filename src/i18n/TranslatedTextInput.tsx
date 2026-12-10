import React, { forwardRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { useLanguageStore } from './languageStore';
import { translate } from './translations';

const TranslatedTextInput = forwardRef<TextInput, TextInputProps>((props, ref) => {
  const language = useLanguageStore(state => state.language);
  const placeholder = typeof props.placeholder === 'string'
    ? translate(props.placeholder, language)
    : props.placeholder;

  return <TextInput {...props} placeholder={placeholder} ref={ref} />;
});

TranslatedTextInput.displayName = 'TranslatedTextInput';

export default TranslatedTextInput;
