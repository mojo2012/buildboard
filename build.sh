#!/bin/bash

cd jenkins-plugin
mvn clean package -Dmaven.test.skip=true
