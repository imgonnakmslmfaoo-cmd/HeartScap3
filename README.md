# Heartscape ♡

Um pequeno universo para conversar, criar grupos e conhecer personagens.

## Desenvolvimento
- Expo SDK 58
- React Native
- Web com React Native Web
- Supabase Auth e Postgres

## Publicação
O GitHub Actions exporta a versão web com Expo e publica em GitHub Pages sempre que há atualização na branch `main`.

## Integração com Supabase
- Cadastro e login com e-mail e senha.
- Perfil criado automaticamente pelo gatilho do banco.
- Grupos, conversas e mensagens salvos no Supabase.
- Atualização em tempo real das mensagens nas conversas.
- Sessão mantida entre aberturas do app.

A chave usada no cliente é a chave pública (publishable); nenhuma chave secreta de servidor é incluída no aplicativo.

## Próximas etapas
Personagens personalizados, participação de várias pessoas nos grupos e respostas de personagens com IA ainda precisam ser implementados.
