import React from 'react';
import { Text, type TextProps } from 'react-native';
import { useLanguageStore } from './languageStore';
import { translate } from './translations';

const TranslatedText = ({ children, ...props }: TextProps) => {
  const language = useLanguageStore(state => state.language);
  const translatedChildren = React.Children.map(children, child =>
    typeof child === 'string' ? translate(child, language) : child,
  );
  return <Text {...props}>{translatedChildren}</Text>;
};

export default TranslatedText;
